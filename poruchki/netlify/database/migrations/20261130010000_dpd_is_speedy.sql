-- EduBel writes the courier as "dpd-courier" (DPD in Bulgaria = Speedy). Those parcels were not tracked
-- (tracking asks only Speedy and Econt), so they stayed „на път“ for weeks. From now on cb.mts reads it as speedy.
UPDATE orders SET courier = 'speedy' WHERE courier ~* '^dpd' AND tracking_no IS NOT NULL;
