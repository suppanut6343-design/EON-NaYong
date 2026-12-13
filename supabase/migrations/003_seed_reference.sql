-- Na Yong EOC : reference data (no personal data)
insert into public.tambons(code, name) values
 ('920801','นาโยงเหนือ'),('920802','ช่อง'),('920803','ละมอ'),
 ('920804','โคกสะบ้า'),('920805','นาหมื่นศรี'),('920806','นาข้าวเสีย')
on conflict (code) do update set name = excluded.name;

insert into public.vulnerable_groups(code, name, priority) values
 ('VENT','ใช้เครื่องช่วยหายใจ',1),
 ('O2','ใช้ออกซิเจน',1),
 ('BED','ติดเตียง',1),
 ('HD','ฟอกไต (HD)',1),
 ('PD','ล้างไตทางช่องท้อง (PD)',1),
 ('PREG36','ตั้งครรภ์ ≥36 สัปดาห์',1),
 ('PREGRISK','ตั้งครรภ์มีภาวะแทรกซ้อน',1),
 ('DEVICE','มีอุปกรณ์/สายทางการแพทย์',2),
 ('SCI','ไขสันหลังบาดเจ็บ',2),
 ('INFANT','เด็กอายุ <6 เดือน',2),
 ('HOME','ติดบ้าน',2),
 ('ULCER','แผลกดทับ',2),
 ('TBI','บาดเจ็บสมอง',3),
 ('STROKE','โรคหลอดเลือดสมอง',3),
 ('SMI','จิตเวช (SMI)',3),
 ('ELD80','ผู้สูงอายุ >80 ปี',3),
 ('D_MOVE','พิการทางการเคลื่อนไหว/ร่างกาย',2),
 ('D_SEE','พิการทางการมองเห็น',2),
 ('D_HEAR','พิการทางการได้ยิน/สื่อความหมาย',3),
 ('D_MIND','พิการทางจิตใจ/พฤติกรรม',3),
 ('D_IQ','พิการทางสติปัญญา',3),
 ('D_LEARN','พิการทางการเรียนรู้',4),
 ('D_AUTISM','พิการทางออทิสติก',3),
 ('D_MULTI','พิการซ้ำซ้อน',2),
 ('D_OTHER','พิการ (ไม่ระบุ)',4)
on conflict (code) do update set name = excluded.name, priority = excluded.priority;

-- หน่วยบริการ: รหัสและพิกัดเป็นค่าเริ่มต้น ให้แอดมินตรวจ/แก้ในหน้า "ตั้งค่า"
insert into public.facilities(id, name, type, tambon_code) values
 ('NY-HOSP','โรงพยาบาลนาโยง','รพ.','920801'),
 ('NY-SSA','สำนักงานสาธารณสุขอำเภอนาโยง','สสอ.','920801')
on conflict (id) do nothing;

-- สถานีที่ทราบค่าจากระบบ EOC ตรัง (ระดับตลิ่ง 36.00 ม.); พิกัดและเกณฑ์ต้องตรวจสอบ
insert into public.stations(id, name, kind, source, bank_level, watch_value, critical_value) values
 ('W-NANGNOI','ฝายคลองนางน้อย','water','ThaiWater', 36.00, 28.00, 34.00),
 ('R-NAYONG-NP','อุทยานแห่งชาติ (อ.นาโยง)','rain','ThaiWater', null, 60, 90)
on conflict (id) do nothing;

insert into public.eoc_status(id, is_open, level, note) values (1, false, 'ปกติ', 'ภาวะปกติ ระบบเฝ้าระวังอัตโนมัติ')
on conflict (id) do nothing;
