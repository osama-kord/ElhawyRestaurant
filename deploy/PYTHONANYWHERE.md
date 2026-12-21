# النشر على PythonAnywhere

الموقع كله (React + Django) بيشتغل كـ Web app واحدة. Django بيعرض نسخة React المبنية من `backend/spa`.

## 1) امسح الموقع القديم
- من تبويب **Web**: افتح الموقع القديم واضغط **Delete** في آخر الصفحة.
- (اختياري) من **Bash console** امسح فولدر الموقع القديم بعد ما تتأكد من اسمه: `ls ~` ثم `rm -rf ~/اسم_الفولدر`.

## 2) نزّل المشروع وجهّزه (Bash console)
```bash
cd ~ && git clone https://github.com/osama-kord/elhawyrestaurant.git ElhawyRestaurant
cd ElhawyRestaurant && git checkout claude/gracious-lovelace-nj4pgw
bash deploy/pythonanywhere_setup.sh
```
لو `python3.13` مش موجود: `PA_PYTHON=python3.12 bash deploy/pythonanywhere_setup.sh`

## 3) اعمل الـ Web app (تبويب Web)
1. **Add a new web app** ← **Manual configuration** ← نفس نسخة Python (3.13).
2. **Virtualenv**: `/home/USERNAME/.virtualenvs/elhawy`
3. **Source code**: `/home/USERNAME/ElhawyRestaurant/backend`
4. **Static files**:
   | URL | Directory |
   |---|---|
   | `/static/` | `/home/USERNAME/ElhawyRestaurant/backend/staticfiles` |
   | `/media/` | `/home/USERNAME/ElhawyRestaurant/backend/media` |
   | `/assets/` | `/home/USERNAME/ElhawyRestaurant/backend/spa/assets` |
5. فعّل **Force HTTPS**.

## 4) شغّل السكربت تاني
```bash
bash ~/ElhawyRestaurant/deploy/pythonanywhere_setup.sh
```
هيكتب ملف الـ WSGI ويعمل Reload. بعدها افتح `https://USERNAME.pythonanywhere.com`.

## حساب الأدمن
```bash
cd ~/ElhawyRestaurant/backend && ~/.virtualenvs/elhawy/bin/python manage.py createsuperuser
```

## تحديث الموقع بعد أي تعديل
ابني الفرونت على جهازك (`bash deploy/build_frontend.sh`) واعمل commit وpush، وبعدين على PythonAnywhere شغّل `bash ~/ElhawyRestaurant/deploy/pythonanywhere_setup.sh`.

> ملاحظة: الحساب المجاني على PythonAnywhere بيمنع الاتصال بأغلب المواقع الخارجية، فالدفع بـ Paymob وإشعارات واتساب مش هيشتغلوا عليه.

## نسخة احتياطية يومية (مهم)
من تبويب **Tasks** في PythonAnywhere اعمل Scheduled task يومية (مثلًا الساعة 5 الصبح) بالأمر ده:
```bash
cd ~/ElhawyRestaurant/backend && ~/.virtualenvs/elhawy/bin/python manage.py backup_db --keep 14
```
النسخ بتتحفظ في `backend/backups/` (آخر 14 يوم). للاسترجاع:
```bash
cd ~/ElhawyRestaurant/backend && ~/.virtualenvs/elhawy/bin/python manage.py loaddata backups/<اسم الملف>.json.gz
```

## النقل لـ PostgreSQL (لما الحساب يبقى مدفوع)
1. خد نسخة: `python manage.py backup_db`
2. فعّل PostgreSQL من تبويب **Databases** وحط الرابط في `backend/.env` بدل `USE_SQLITE=1`:
   `DATABASE_URL=postgres://USER:PASSWORD@HOST:PORT/DBNAME`
3. `python manage.py migrate` وبعدين `python manage.py loaddata backups/<آخر نسخة>.json.gz`
4. Reload من تبويب Web.

الخطوات دي اتجربت محليًا: كل البيانات اتنقلت من SQLite لـ PostgreSQL 16 بنفس الأعداد، والاختبارات كلها ناجحة على PostgreSQL.

## كوبونات الخصم
من لوحة التحكم ← **الكوبونات**. الخصم على الأكل بس (مش التوصيل)، وتقدر تحدد أقصى خصم، أقل طلب، آخر يوم، وعدد مرات الاستخدام لكل رقم.

## SEO والتطبيق (PWA)

- كل صفحة بتطلع من السيرفر بعنوان ووصف وصورة مشاركة خاصة بيها، وكل طبق ليه لينك (`/menu/<slug>`) بيظهر في واتساب/فيسبوك بصورته وسعره.
- `PUBLIC_SITE_URL=https://<domain>` في `.env` (اختياري؛ لو مش موجود بيستخدم دومين الطلب نفسه). ضيفه لو عندك أكتر من دومين.
- `https://<domain>/sitemap.xml` و `https://<domain>/robots.txt` جاهزين. بعد الرفع: ادخل Google Search Console ← أضف الموقع ← Sitemaps ← اكتب `sitemap.xml`.
- صور المشاركة بتتعمل أول مرة حد يفتح لينك الطبق، وبتتحفظ في `media/og/products/` (ممكن تمسحها في أي وقت وهتتعمل تاني).
- التطبيق (PWA) محتاج HTTPS (PythonAnywhere بيوفره). بعد أي تحديث: `bash deploy/build_frontend.sh` وبعدين Reload، والموبايلات بتاخد النسخة الجديدة لوحدها.
- اللي بيتحفظ على الموبايل للأوفلاين: شكل الموقع، المنيو والأسعار والفروع، والصور. الطلبات والكوبونات ولوحة التحكم عمرها ما بتتحفظ.
- **تجهيز الديمو وسيناريو العرض:** شوف [DEMO.md](DEMO.md).
