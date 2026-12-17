// Read-only verification after an operator has used MySpeedy.
// https://services.speedy.bg/api/docs/ §§2.1.5–6, 3.1.1.1, 3.9, 3.26 and 4.1.
import { speedy, speedyState, type Creds } from "./couriers.mts";
import { HttpError } from "./http.mts";
import { clean, phoneKey } from "./redirect-match.mts";

type Reader = typeof speedy;
const fail = (message: string, code = "speedy_proof") => new HttpError(409, code, message);
const unavailable = () => fail("Спиди не потвърди данните. Изчакай и провери отново. Не изпращай втора пратка.");
const changed = () => fail("Статусът на пратката изисква проверка в MySpeedy. Не изпращай втора пратка.");
const notLinked = () => fail("Спиди още не потвърждава връзката между двете товарителници. Провери номерата в MySpeedy.");
const id = (v: any) => typeof v === "string" && /^[1-9]\d{5,19}$/.test(v);
const cents = (v: unknown) => {
  if ((typeof v !== "string" && typeof v !== "number") || !/^\d+(?:\.\d{1,2})?$/.test(String(v))) return null;
  const n = Math.round(Number(v) * 100);
  return Number.isSafeInteger(n) ? n : null;
};

function reader(creds: Creds, read: Reader) {
  return async (path: string, body: Record<string, unknown>) => {
    try {
      if (!creds?.user || !creds.pass) throw unavailable();
      const result = await read(path, creds, body);
      if (!result || result.error) throw unavailable();
      return result;
    } catch {
      // The API and third party errors may include credentials or personal data.
      throw unavailable();
    }
  };
}
type Query = ReturnType<typeof reader>;

// OrderDesk tracks the one parcel, which can have a different id from its shipment.
async function shipment(query: Query, key: string) {
  if (!id(key)) throw notLinked();
  const { shipments } = await query("/shipment/info", { shipmentIds: [key] });
  const s = shipments?.[0];
  if (!Array.isArray(shipments) || shipments.length !== 1 || !s || s.error || !id(s.id)) throw unavailable();
  const list = s.content?.parcels;
  if (s.pendingShipment || s.content?.pendingParcels || s.returnShipmentId ||
      (s.content?.parcelsCount != null && s.content.parcelsCount !== 1) ||
      (list != null && (!Array.isArray(list) || list.length !== 1 || !id(list[0]?.id)))) throw changed();
  const number: string = list?.[0].id ?? s.id;
  if (s.id !== key && number !== key) throw notLinked();
  return { s, number };
}

async function sourceShipment(query: Query, trackingNo: string, shipmentId?: string) {
  const original = await shipment(query, shipmentId ?? trackingNo);
  if (original.number !== trackingNo || (shipmentId != null &&
      (original.s.id !== shipmentId || original.s.content?.parcels?.[0]?.id !== trackingNo))) throw notLinked();
  return original;
}

// 115 = redirected, 116 = forwarded. Neither by itself identifies the new parcel.
// Unknown, refused, returned, stopped, cancelled and closed parcels need a manual check.
const working = new Set([1, 2, 11, 12, -14, 21, 38, 39, 44, 69, 115, 116, 134, 136, 144, 148, 152, 164, 169, 175, 181, 190, 217, 1134]);
const refusals = new Set(["12", "14", "15", "16", "46", "49", "67", "1004", "1006"]);
async function scan(query: Query, number: string) {
  const { parcels } = await query("/track", { parcels: [{id: number}], lastOperationOnly: false });
  const parcel = parcels?.[0], ops: any[] = parcel?.operations;
  if (!Array.isArray(parcels) || parcels.length !== 1 || parcel?.error || parcel?.parcelId !== number ||
      !Array.isArray(ops) || !ops.length) throw unavailable();
  if (ops.some(o => !working.has(o?.operationCode) || !Number.isFinite(Date.parse(o.dateTime)) ||
    o.returnShipmentId || (o.exceptionCodes != null && (!Array.isArray(o.exceptionCodes) ||
      o.exceptionCodes.some((e: unknown) => refusals.has(String(e))))))) throw changed();
  return {
    state: speedyState(ops),
    moved: ops.some(o => o.operationCode === 115 || o.operationCode === 116 ||
      o.exceptionCodes?.some((e: unknown) => String(e) === "1005") || o.redirectShipmentId),
    links: ops.filter(o => o.redirectShipmentId).map(o => o.redirectShipmentId),
  };
}

async function secondary(query: Query, shipmentId: string): Promise<string[]> {
  const {shipments} = await query(`/shipment/${shipmentId}/secondary`, {types: ["REDIRECT", "SEND_BACK"]});
  if (!Array.isArray(shipments) || shipments.some(s => s?.type !== "REDIRECT" || !id(s.id))) throw changed();
  return shipments.map(s => s.id);
}

function checkRecipient(s: any, order: any) {
  const r = s.recipient, d = order?.delivery;
  if (!r || !clean(order?.customer_name) || clean(r.clientName) !== clean(order.customer_name) ||
      (clean(r.contactName) && clean(r.contactName) !== clean(order.customer_name)))
    throw fail("Името на получателя не е потвърдено от Спиди.");
  // Some contracts omit phones entirely. A name match alone is insufficient.
  const numbers = [...(Array.isArray(r.phones) ? r.phones : []), ...[r.phone1, r.phone2, r.phone3].filter(Boolean)];
  const phone = phoneKey(order.phone);
  if (!/^\d{9}$/.test(phone) || !numbers.length || numbers.some(p => !/^\+?[\d\s()-]+$/.test(p?.number) || phoneKey(p.number) !== phone))
    throw fail("Телефонът липсва, скрит е или не съвпада. Нужна е ръчна проверка в MySpeedy.", "speedy_phone");

  const a = r.address;
  const city = (v: unknown) => clean(v).replace(/^(гр\.|с\.|град |село )\s*/u, "");
  const office = d?.type === "office" || d?.type === "automat";
  const address = clean([order.address, order.address2].filter(Boolean).join(", "));
  const placeOK = office
    ? /^[1-9]\d*$/.test(String(d.officeId)) && String(r.pickupOfficeId) === String(d.officeId)
    : d?.type === "address" && !r.pickupOfficeId && !r.pickupGeoPUDOId && a?.countryId === 100 &&
      city(order.city) && city(a.siteName) === city(order.city) && (!order.zip || clean(order.zip) === clean(a.postCode)) &&
      address && clean(a.localAddressString || a.addressNote) === address;
  if (!placeOK || (a?.countryId != null && a.countryId !== 100)) throw fail("Спиди не потвърди офиса или адреса на получателя.");
}

function checkAmount(s: any, order: any) {
  const cod = s.service?.additionalServices?.cod;
  const amount = cents(order?.total);
  if (!amount || order.currency !== "EUR" || order.paid || cod?.currencyCode !== "EUR" ||
      ((cod.amount != null || cod.fiscalReceiptItems == null) && cents(cod.amount) !== amount) ||
      cod.includeShippingPrice || cod.payoutToThirdParty ||
      s.payment?.courierServicePayer !== "SENDER" || s.payment?.packagePayer === "RECIPIENT" ||
      s.payment?.declaredValuePayer === "RECIPIENT")
    throw fail("Провери наложения платеж, валутата и кой плаща доставката в MySpeedy.");
  // Verify the fiscal total independently, even if a base COD amount was supplied.
  if (cod.fiscalReceiptItems != null) {
    const lines = cod.fiscalReceiptItems;
    if (!Array.isArray(lines) || !lines.length || lines.some(x => cents(x?.amountWithVat) === null) ||
        lines.reduce((sum: number, x: any) => sum + cents(x.amountWithVat)!, 0) !== amount)
      throw fail("Сумата по фискалния бон и наложеният платеж не съвпадат.");
  }
}

export async function readSpeedyProof(creds: Creds, trackingNo: string, wanted: string, target: any, read: Reader = speedy, shipmentId?: string) {
  const query = reader(creds, read);
  if (!id(trackingNo) || (wanted !== "" && (!id(wanted) || wanted === trackingNo))) throw notLinked();
  const [original, before] = await Promise.all([sourceShipment(query, trackingNo, shipmentId), scan(query, trackingNo)]);
  const old = original.s;
  if (before.state.final || old.delivery?.deliveryDateTime || !before.moved) throw notLinked();
  const links = [...before.links];
  if (old.redirectShipmentId) links.push(old.redirectShipmentId);
  if (!links.length) links.push(...await secondary(query, old.id));
  const nextId = links[0];
  // Never query an arbitrary user-supplied number, even for an op 116 with no linked shipment.
  if (!id(nextId) || nextId === original.number || nextId === old.id || links.some(v => v !== nextId)) throw notLinked();
  const {s, number} = await shipment(query, nextId);
  if (s.id !== nextId || number === original.number || number === old.id ||
      (wanted !== "" && wanted !== number && wanted !== s.id) || s.redirectShipmentId ||
      (s.primaryShipment && (s.primaryShipment.id !== old.id || s.primaryShipment.type !== "REDIRECT")) ||
      (old.sender?.clientId != null && old.sender.clientId !== s.sender?.clientId)) throw notLinked();
  checkRecipient(s, target);
  checkAmount(s, target);
  const priorCod = old.service?.additionalServices?.cod;
  const nextCod = s.service.additionalServices.cod;
  if ((old.payment?.courierServicePayer && old.payment.courierServicePayer !== s.payment.courierServicePayer) ||
      (priorCod && ((priorCod.processingType ?? "CASH") !== (nextCod.processingType ?? "CASH") ||
        Boolean(priorCod.payoutToLoggedClient) !== Boolean(nextCod.payoutToLoggedClient))))
    throw fail("Платецът на доставката или начинът на изплащане на наложения платеж е променен.");
  const {state, moved} = await scan(query, number);
  if (moved || (state.final && state.status !== "delivered") ||
      (s.delivery?.deliveryDateTime && !state.deliveredAt) || (state.status === "delivered" && !state.deliveredAt)) throw changed();
  const total = s.price?.currency === "EUR" ? cents(s.price.total) : null;
  return {number, shipmentId: s.id as string, cost: total === null ? null : total / 100,
    payer: s.payment.courierServicePayer as string, currency: "EUR", status: state.status,
    deliveredAt: state.deliveredAt, officeAt: state.officeAt ?? null};
}

// Only an explicit operator release may use this check. Silence or a timeout is never a cancellation.
export async function readSpeedyUnchanged(creds: Creds, trackingNo: string, source: any, read: Reader = speedy) {
  const query = reader(creds, read);
  if (!id(trackingNo) || (source?.tracking_no && source.tracking_no !== trackingNo)) throw notLinked();
  const {s, number} = await sourceShipment(query, trackingNo, source?.waybill?.shipmentId);
  if (s.redirectShipmentId || s.delivery?.deliveryDateTime || s.primaryShipment?.type === "SEND_BACK") throw changed();
  checkRecipient(s, source);
  checkAmount(s, source);
  const [links, original] = await Promise.all([secondary(query, s.id), scan(query, number)]);
  const {state} = original;
  if (links.length || original.moved || state.status !== "at_office" || !state.officeAt ||
    (source.office_since && Math.floor(Date.parse(state.officeAt) / 1000) !== Math.floor(new Date(source.office_since).getTime() / 1000)))
    throw fail("Спиди не потвърди, че първоначалната пратка още чака в същия офис. Провери в MySpeedy.");
  return true;
}
