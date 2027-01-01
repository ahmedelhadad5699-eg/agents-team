# مشكاة على الأندرويد (APK)

تطبيق بسيط بيفتح موقع مشكاة (https://ahmedelhadad5699-eg.github.io/mishkat/) جوه شاشة كاملة.
الـAPK بيتبني أوتوماتيك على GitHub Actions من ملف `.github/workflows/build-apk.yml`.

## تحميل الـAPK

- من صفحة الإصدارات: `Releases` ← `apk-latest` ← ملف `mishkat.apk`.
- أو من تبويب `Actions` ← آخر تشغيل ناجح لـ `build-apk` ← `mishkat-apk` (ده بيحتاج تكون داخل على GitHub).

## التثبيت على الموبايل

1. نزّل `mishkat.apk`.
2. افتح الملف، ولو اتطلب منك اسمح بالتثبيت من المصدر ده (إعدادات ← التطبيقات ← التثبيت من مصادر غير معروفة).
3. اضغط تثبيت.

## ملاحظات

- الـAPK مُوقّع بمفتاح التطوير (debug)، يعني للتثبيت المباشر بس، مش جاهز لمتجر جوجل بلاي.
- التحديث لنسخة جديدة ممكن يطلب تمسح النسخة القديمة الأول، لأن كل بناء بيتوقّع بمفتاح مختلف.
- التطبيق بيحتاج نت عشان يفتح الموقع. من غير نت بيظهر شاشة "جرّب تاني".

## البناء محليًا (اختياري)

محتاج JDK 17 وGradle 8.7 وAndroid SDK (platform 34، build-tools 34.0.0):

```
cd android
gradle assembleDebug
```

الـAPK هيطلع في `android/app/build/outputs/apk/debug/app-debug.apk`.
