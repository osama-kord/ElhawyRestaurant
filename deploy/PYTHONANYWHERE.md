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

- الدخول من `https://DOMAIN/dashboard` (مفيش لينك ليها في الموقع، عن قصد).
- الحساب ده هو "صاحب الحساب": مدير على طول، ومحدش يقدر يوقفه أو يغيّر صلاحيته من اللوحة.
- باقي الموظفين بيتعملوا من اللوحة نفسها (صفحة **الموظفين**)، كل واحد بحساب لوحده:
  - **كاشير**: الطلبات، ويعلّم صنف إنه خلص، ويوقف استقبال الطلبات مؤقتًا. مش بيشوف الإحصائيات ولا الأسعار ولا الكوبونات ولا الإعدادات.
  - **مطبخ**: شاشة المطبخ بس (`/dashboard/kitchen`): الطلبات المؤكدة بأصنافها وملاحظاتها، وزرار "ابدأ التحضير" و"جاهز". مش بيشوف أسعار ولا أرقام تليفونات ولا عناوين. الكاشير والمدير يقدروا يفتحوا الشاشة دي كمان من القايمة.
  - **مدير**: كل اللوحة، ومنها إضافة الأصناف والموظفين.
- لو موظف ساب الشغل: اقفل حسابه من نفس الصفحة، وهيتطرد من أي جهاز كان فاتح عليه. ولو حد نسي كلمة السر: "كلمة سر جديدة".
- **سجل الحركات** (للمديرين بس): مين أكّد أو لغى طلب، ومين غيّر سعر أو قفل صنف، ومين وقف الطلبات، وأي محاولة دخول بكلمة سر غلط على حساب موظف. محدش يقدر يعدّل فيه أو يمسحه من اللوحة.
- الأصناف والأقسام والصور بتتضاف من **المنيو** في اللوحة. الصور بتتصغّر لوحدها وبتتحفظ في `backend/media/products/`، وأمر المهام اليومية اللي تحت بياخد نسخة منها.

## تحديث الموقع بعد أي تعديل
ابني الفرونت على جهازك (`bash deploy/build_frontend.sh`) واعمل commit وpush، وبعدين على PythonAnywhere شغّل `bash ~/ElhawyRestaurant/deploy/pythonanywhere_setup.sh`.

السكربت بيشغّل `manage.py fill_english` كمان: بيملا الترجمة الإنجليزي للبيانات التجريبية في الخانات الفاضية بس، ومابيغيّرش أي حاجة اتكتبت من لوحة التحكم.

> ملاحظة: الحساب المجاني على PythonAnywhere بيمنع الاتصال بأغلب المواقع الخارجية، فالدفع بـ Paymob وإشعارات واتساب مش هيشتغلوا عليه.

## المهام اليومية: نسخة احتياطية + ملخص اليوم (مهم)
من تبويب **Tasks** في PythonAnywhere اعمل Scheduled task يومية بالأمر ده:
```bash
cd ~/ElhawyRestaurant/backend && ~/.virtualenvs/elhawy/bin/python manage.py daily_tasks
```
- **الميعاد:** خليه بعد قفل المطعم وقبل الفتح. مواعيد PythonAnywhere بتوقيت UTC، يعني `02:00` هناك = 4 الفجر بتوقيت مصر في الشتا (5 في الصيف).
- **الأمر ده بيعمل 4 حاجات ورا بعض** (لو واحدة وقعت، الباقي بيكمل):
  1. نسخة من قاعدة البيانات (آخر 14 يوم).
  2. نسخة من صور الأصناف في `backups/media-latest.tar.gz`.
  3. ملخص اليوم اللي خلص (عدد الطلبات والإيراد والأكثر طلبًا والمقارنة بالأسبوع اللي فات) بيوصل إشعار على موبايلات المديرين اللي مفعّلين "إشعارات الطلبات".
  4. مسح سجل الحركات اللي عدّى عليه أكتر من 6 شهور.
- **تجربة الملخص من غير ما يتبعت:** `python manage.py send_daily_summary --dry-run`.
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

## إشعارات الموبايل (Web Push)

- ببلاش ومن غير رقم. سكريبت الرفع بيعمل مفاتيح الإشعارات (`VAPID_*`) أول مرة ويحطها في `.env`، ومش بيغيرها بعد كده.
  - **متغيرش المفاتيح دي:** لو اتغيرت، كل الأجهزة المشتركة هتحتاج تفعّل الإشعارات من جديد.
- **العميل:** زرار "فعّل الإشعارات" في صفحة متابعة الطلب، وبيوصله إشعار مع كل تغيير في حالة الطلب.
- **المطعم:** زرار "فعّل إشعارات الطلبات" في صفحة الطلبات بلوحة التحكم، وأي جهاز مفعّل عليه بيرن مع كل طلب جديد.
- **الآيفون:** الإشعارات بتشتغل بس بعد تثبيت التطبيق على الشاشة الرئيسية (iOS 16.4 أو أحدث). الموقع بيشرح ده للعميل.
- **حساب PythonAnywhere المجاني:** بيسمح بالاتصال بمواقع معينة بس.
  - السيرفر بيبعت الإشعارات لـ `fcm.googleapis.com` (أندرويد وكروم) و `web.push.apple.com` (الآيفون) و `updates.push.services.mozilla.com` (فايرفوكس).
  - لو إشعارات جهاز معين مش بتوصل، شوف error log في تبويب Web. لو فيه رفض اتصال للموقع ده، اطلب من PythonAnywhere يضيفوه، أو استخدم حساب مدفوع.
  - الطلب نفسه عمره ما بيقف بسبب الإشعارات.
