import {deflateRawSync} from "node:zlib";

// Small Office Open XML writer, no formulas, external references or macros.
export function zip(files:Record<string,Buffer>){
  const blocks:Buffer[]=[], directory:Buffer[]=[];
  let offset=0;
  for(const [name,data] of Object.entries(files)){
    const bytes=Buffer.from(name), packed=deflateRawSync(data);
    let crc=-1;
    for(const b of data){
      crc^=b;
      for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
    }
    const h=Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50); h.writeUInt16LE(20,4);h.writeUInt16LE(2048,6);
    h.writeUInt16LE(8,8);h.writeUInt16LE(33,12);h.writeUInt32LE((~crc)>>>0,14);
    h.writeUInt32LE(packed.length,18);h.writeUInt32LE(data.length,22);h.writeUInt16LE(bytes.length,26);
    const c=Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);h.copy(c,6,4);c.writeUInt32LE(offset,42);
    directory.push(c,bytes);blocks.push(h,bytes,packed);
    offset+=h.length+bytes.length+packed.length;
  }
  const end=Buffer.alloc(22), dc=Buffer.concat(directory);
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(directory.length/2,8);end.writeUInt16LE(directory.length/2,10);
  end.writeUInt32LE(dc.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...blocks,dc,end]);
}
const esc=(x:unknown)=>String(x??"").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
export function workbook(sheets:Record<string,any[][]>){
  const ns="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const rel="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const links=(items:string[][])=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+items.map(([t,p],i)=>'<Relationship Id="r'+i+'" Type="'+rel+'/'+t+'" Target="'+p+'"/>').join("")+'</Relationships>';
  const files:Record<string,Buffer>={};
  const add=(name:string,x:string)=>files[name]=Buffer.from('<?xml version="1.0" encoding="UTF-8"?>'+x);
  const names=Object.keys(sheets);
  add("_rels/.rels",links([["officeDocument","xl/workbook.xml"]]));
  add("xl/_rels/workbook.xml.rels",links([...names.map((_,i)=>["worksheet","worksheets/s"+i+".xml"]),["styles","styles.xml"]]));
  const override=(p:string,t:string)=>'<Override PartName="/xl/'+p+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.'+t+'+xml"/>';
  add("[Content_Types].xml",'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+override("workbook","sheet.main")+override("styles","styles")+names.map((_,i)=>override("worksheets/s"+i,"worksheet")).join("")+'</Types>');
  add("xl/workbook.xml",'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets>'+names.map((n,i)=>'<sheet name="'+esc(n)+'" sheetId="'+(i+1)+'" r:id="r'+i+'"/>').join("")+'</sheets></workbook>');
  add("xl/styles.xml",'<styleSheet xmlns="'+ns+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF115669"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf xfId="0" fontId="1" fillId="2" applyFill="1" applyFont="1"/><xf xfId="0" numFmtId="4" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');
  names.forEach((name,i)=>{
    const rows=sheets[name],cols=rows[0].map((_,j)=>'<col min="'+(j+1)+'" max="'+(j+1)+'" width="'+Math.min(64,Math.max(17,...rows.slice(0,200).map(r=>String(r[j]??"").length+5)))+'" customWidth="1"/>').join("");
    const body=rows.map((r,n)=>'<row r="'+(n+1)+'">'+r.map(v=>Number.isFinite(v)?'<c s="2"><v>'+v+'</v></c>':'<c s="'+(n?0:1)+'" t="inlineStr"><is><t>'+esc(v)+'</t></is></c>').join("")+'</row>').join("");
    add("xl/worksheets/s"+i+".xml",'<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+cols+'</cols><sheetData>'+body+'</sheetData><autoFilter ref="A1:'+String.fromCharCode(64+rows[0].length)+rows.length+'"/></worksheet>');
  });
  return zip(files);
}
