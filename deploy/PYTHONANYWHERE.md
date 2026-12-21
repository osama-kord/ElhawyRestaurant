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
