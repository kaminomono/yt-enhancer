// 會員徽章／自訂表情符號／頭像／橫幅下載器 — 由油猴腳本「YouTube會員徽章/自訂表情符號/頭像/橫幅下載器」v1.2.1 改寫
//   來源：「YouTube 會員徽章及自訂表情符號圖標下載器」https://greasyfork.org/scripts/511962
//     Copyright (c) 2024 kkom kbro — MIT License
//     Modifications Copyright (c) 2026 kaminomono — MIT License
//     MIT 授權條款全文見專案根目錄 LICENSE（條款相同）
//   MAIN world（需要攔截頁面的 fetch 記錄 youtubei 回應、讀元件資料），頂層 document_start ＋ 聊天室框架
//   頻道首頁標頭下方加入下載面板：會員徽章 ZIP、自訂表情 ZIP、頭像、橫幅（輸出與檔名和油猴版相同，存到下載資料夾）
//   表情名稱快取：在影片留言框或直播聊天室打開表情選單時記住名稱（上限 5000 筆）
//   與油猴版的差異：
//     - 移除 Tampermonkey 沙盒用的 setImmediate 修正（MAIN world 不需要，留著會改到 YouTube 頁面本身）
//     - JSZip 改用擴充內建（window.__yteJSZip，下載時才取用）；FileSaver 的 saveAs 改為 <a download>
//     - GM_getValue / GM_setValue 改為擴充儲存空間：記憶體副本＋ content/asset-bridge.js 以 CustomEvent 讀寫
//       chrome.storage.local（key emojiNameCache，寫入時合併、超過 5000 筆刪最舊，並同步到其他分頁 / 聊天室框架）
//     - 開關：面板（assetPanel）、名稱收集（assetHarvest），由 asset-bridge 傳入並即時套用
//     - 面板 id 改為 yte-channel-asset-panel
(function() {
    'use strict';
    if (window.__yteAssetDl) return;
    window.__yteAssetDl = true;

    // ---- 擴充設定與名稱快取（由 content/asset-bridge.js 提供） ----
    const cfg = { panel: true, harvest: true };
    let nameStore = {};          // 記憶體副本（GM_getValue 的來源）
    let storeLoaded = false;
    const pendingWrites = [];    // 快取載入前的寫入，載入後一併送出
    document.addEventListener('yte:asset-state', (e) => {
        try {
            const d = JSON.parse(e.detail);
            if (d.cfg) { cfg.panel = d.cfg.panel !== false; cfg.harvest = d.cfg.harvest !== false; }
            if (d.names && typeof d.names === 'object') nameStore = d.names;
            if (!storeLoaded) {
                storeLoaded = true;
                pendingWrites.splice(0).forEach((o) => sendNames(o));
            }
            if (window.top === window.self) ensureChannelPanel();
        } catch (err) { /* ignore */ }
    });
    function sendNames(obj) {
        document.dispatchEvent(new CustomEvent('yte:asset-names-save', { detail: JSON.stringify(obj) }));
    }
    // 讓 bridge 傳目前狀態過來（兩邊載入順序不固定，雙向都會觸發）
    document.dispatchEvent(new CustomEvent('yte:asset-request'));

    // Tampermonkey API 對應
    const unsafeWindow = window;
    function GM_getValue(key, def) {
        return key === NAME_CACHE_KEY ? nameStore : def;
    }
    function GM_setValue(key, value) {
        if (key !== NAME_CACHE_KEY || !value || typeof value !== 'object') return;
        nameStore = value;
        if (storeLoaded) sendNames(value); else pendingWrites.push(value);
    }
    // FileSaver.saveAs 對應：存到瀏覽器的下載資料夾
    function saveAs(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        (document.body || document.documentElement).appendChild(a);
        a.click();
        setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 60000);
    }



    const replacementNames = [
        "新規メンバー",
        "１か月",
        "２か月",
        "６か月",
        "１年",
        "２年",
        "３年",
        "４年",
        "５年"
    ];

    const labels = {
    "af-ZA": {
        prefix: "Voorvoegsel",
        suffix: "Achtervoegsel",
        capitalize: "Kapitaliseer die eerste letter as dit met 'n letter begin",
        download: "Ikone aflaai!"
    },
    "az-Latn-AZ": {
        prefix: "Ön əlavə",
        suffix: "Arxa əlavə",
        capitalize: "Əgər hərf ilə başlayırsa, ilk hərfi böyük edin",
        download: "İkonu yükləyin!"
    },
    "id-ID": {
        prefix: "Awalan",
        suffix: "Akhiran",
        capitalize: "Jika dimulai dengan huruf, kapitalisasi huruf pertama",
        download: "Unduh ikon!"
    },
    "ms-MY": {
        prefix: "Awalan",
        suffix: "Akhiran",
        capitalize: "Jika bermula dengan huruf, besar huruf pertama",
        download: "Muat turun ikon!"
    },
    "bs-Latn-BA": {
        prefix: "Prefiks",
        suffix: "Sufiks",
        capitalize: "Ako počinje sa slovom, kapitalizuj prvo slovo",
        download: "Preuzmi ikonu!"
    },
    "ca-ES": {
        prefix: "Prefix",
        suffix: "Sufix",
        capitalize: "Si comença per una lletra, posa en majúscula la primera lletra",
        download: "Descarrega la icona!"
    },
    "cs-CZ": {
        prefix: "Předpona",
        suffix: "Přípona",
        capitalize: "Pokud začíná písmenem, velké první písmeno",
        download: "Stáhnout ikonu!"
    },
    "da-DK": {
        prefix: "Præfiks",
        suffix: "Suffiks",
        capitalize: "Hvis det starter med et bogstav, skal det første bogstav skrives med stort",
        download: "Hent ikon!"
    },
    "de-DE": {
        prefix: "Präfix",
        suffix: "Suffix",
        capitalize: "Wenn es mit einem Buchstaben beginnt, den ersten Buchstaben großschreiben",
        download: "Symbol herunterladen!"
    },
    "et-EE": {
        prefix: "Eesliide",
        suffix: "Tagae liide",
        capitalize: "Kui see algab tähega, siis suurtäht esimese tähega",
        download: "Laadi ikoon alla!"
    },
    "en-IN": {
        prefix: "Prefix",
        suffix: "Suffix",
        capitalize: "If it starts with a letter, capitalize the first letter",
        download: "Download icon!"
    },
    "en-GB": {
        prefix: "Prefix",
        suffix: "Suffix",
        capitalize: "If it starts with a letter, capitalize the first letter",
        download: "Download icon!"
    },
    "en": {
        prefix: "Prefix",
        suffix: "Suffix",
        capitalize: "If it starts with a letter, capitalize the first letter",
        download: "Download icon!"
    },
    "es-ES": {
        prefix: "Prefijo",
        suffix: "Sufijo",
        capitalize: "Si empieza con una letra, pon en mayúscula la primera letra",
        download: "¡Descargar ícono!"
    },
    "es-419": {
        prefix: "Prefijo",
        suffix: "Sufijo",
        capitalize: "Si empieza con una letra, pon en mayúscula la primera letra",
        download: "¡Descargar ícono!"
    },
    "es-US": {
        prefix: "Prefijo",
        suffix: "Sufijo",
        capitalize: "Si empieza con una letra, pon en mayúscula la primera letra",
        download: "¡Descargar ícono!"
    },
    "eu-ES": {
        prefix: "Aurkeztu",
        suffix: "Atzizkia",
        capitalize: "Letra batekin hasten bada, idatzi lehen letra nagusian",
        download: "Ikonoa jaitsi!"
    },
    "fil-PH": {
        prefix: "Paunang salita",
        suffix: "Sugnay",
        capitalize: "Kung nagsisimula ito sa isang titik, i-capitalize ang unang titik",
        download: "I-download ang icon!"
    },
    "fr-FR": {
        prefix: "Préfixe",
        suffix: "Suffixe",
        capitalize: "S'il commence par une lettre, mettre la première lettre en majuscule",
        download: "Télécharger l'icône !"
    },
    "fr-CA": {
        prefix: "Préfixe",
        suffix: "Suffixe",
        capitalize: "S'il commence par une lettre, mettre la première lettre en majuscule",
        download: "Télécharger l'icône !"
    },
    "gl-ES": {
        prefix: "Prefixo",
        suffix: "Sufixo",
        capitalize: "Se comeza cunha letra, escribe a primeira letra en maiúscula",
        download: "Descargar o ícono!"
    },
    "hr-HR": {
        prefix: "Prefiks",
        suffix: "Sufiks",
        capitalize: "Ako počinje slovom, kapitaliziraj prvo slovo",
        download: "Preuzmi ikonu!"
    },
    "zu-ZA": {
        prefix: "Isithako",
        suffix: "Isiphetho",
        capitalize: "Uma iqala ngeleta, khuphula ileta yokuqala",
        download: "Landa isithonjana!"
    },
    "is-IS": {
        prefix: "Forskeyti",
        suffix: "Eftirskeyti",
        capitalize: "Ef það byrjar á staf, skaltu stórskrifa fyrsta stafinn",
        download: "Sækið táknið!"
    },
    "it-IT": {
        prefix: "Prefisso",
        suffix: "Suffisso",
        capitalize: "Se inizia con una lettera, maiuscola la prima lettera",
        download: "Scarica l'icona!"
    },
    "sw-TZ": {
        prefix: "Kichwa",
        suffix: "Kiambatanishi",
        capitalize: "Ikiwa inaanza na herufi, inua herufi ya kwanza",
        download: "Pakua ikoni!"
    },
    "lv-LV": {
        prefix: "Priekšmets",
        suffix: "Pielikums",
        capitalize: "Ja tas sākas ar burtu, lielais pirmais burts",
        download: "Lejupielādēt ikonu!"
    },
    "lt-LT": {
        prefix: "Priešdėlis",
        suffix: "Priedas",
        capitalize: "Jei prasideda su raide, didžiuoju pirmą raide",
        download: "Atsisiųsti ikoną!"
    },
    "hu-HU": {
        prefix: "Előtag",
        suffix: "Utótag",
        capitalize: "Ha betűvel kezdődik, a nagybetűt az első betűvel",
        download: "Ikont letölteni!"
    },
    "nl-NL": {
        prefix: "Voorvoegsel",
        suffix: "Achtervoegsel",
        capitalize: "Als het begint met een letter, maak de eerste letter hoofdletter",
        download: "Pictogram downloaden!"
    },
    "nb-NO": {
        prefix: "Prefiks",
        suffix: "Suffiks",
        capitalize: "Hvis det begynner med en bokstav, kapitaliser den første bokstaven",
        download: "Last ned ikonet!"
    },
    "uz-Latn-UZ": {
        prefix: "Oldingi qo'shimcha",
        suffix: "Yana qo'shimcha",
        capitalize: "Agar harf bilan boshlangan bo'lsa, birinchi harfni katta qilib qo'ying",
        download: "Ikonni yuklab oling!"
    },
    "pl-PL": {
        prefix: "Prefiks",
        suffix: "Sufiks",
        capitalize: "Jeśli zaczyna się od litery, użyj wielkiej litery na pierwszej literze",
        download: "Pobierz ikonę!"
    },
    "pt-PT": {
        prefix: "Prefixo",
        suffix: "Sufixo",
        capitalize: "Se começar com uma letra, capitaliza a primeira letra",
        download: "Baixar ícone!"
    },
    "pt-BR": {
        prefix: "Prefixo",
        suffix: "Sufixo",
        capitalize: "Se começar com uma letra, capitaliza a primeira letra",
        download: "Baixar ícone!"
    },
    "ro-RO": {
        prefix: "Prefix",
        suffix: "Sufix",
        capitalize: "Dacă începe cu o literă, pune prima literă cu majuscule",
        download: "Descarcă pictograma!"
    },
    "sq-AL": {
        prefix: "Prefiks",
        suffix: "Shtesë",
        capitalize: "Nëse fillon me një shkronjë, shkruaj me shkronjë të madhe shkronjën e parë",
        download: "Shkarko ikonën!"
     },
     "sk-SK": {
        prefix: "Predpona",
        suffix: "Prípona",
        capitalize: "Ak začína písmenom, veľké prvé písmeno",
        download: "Stiahnuť ikonu!"
    },
    "sl-SI": {
        prefix: "Predpona",
        suffix: "Pripona",
        capitalize: "Če se začne z črko, z velikimi začetnicami",
        download: "Prenesi ikono!"
    },
    "sr-Latn-RS": {
        prefix: "Prefiks",
        suffix: "Sufiks",
        capitalize: "Ako počinje slovom, kapitalizuj prvo slovo",
        download: "Preuzmi ikonu!"
    },
    "fi-FI": {
        prefix: "Etuliite",
        suffix: "Loppuliite",
        capitalize: "Jos se alkaa kirjaimella, isolla ensimmäisellä kirjaimella",
        download: "Lataa ikoni!"
    },
    "sv-SE": {
        prefix: "Prefix",
        suffix: "Suffix",
        capitalize: "Om det börjar med en bokstav, skriv första bokstaven med stort",
        download: "Ladda ner ikon!"
    },
    "vi-VN": {
        prefix: "Tiền tố",
        suffix: "Hậu tố",
        capitalize: "Nếu bắt đầu bằng chữ cái, viết hoa chữ cái đầu tiên",
        download: "Tải xuống biểu tượng!"
    },
    "tr-TR": {
        prefix: "Önek",
        suffix: "Sonek",
        capitalize: "Eğer bir harfle başlıyorsa, ilk harfi büyük yaz",
        download: "İkonu indir!"
    },
    "be-BY": {
        prefix: "Префікс",
        suffix: "Суфікс",
        capitalize: "Калі пачынаецца з літары, напішыце першую літару з вялікай",
        download: "Спампаваць значок!"
    },
    "bg-BG": {
        prefix: "Префикс",
        suffix: "Суфикс",
        capitalize: "Ако започва с буква, направете първата буква главна",
        download: "Изтеглете иконата!"
    },
    "ky-KG": {
        prefix: "Префикс",
        suffix: "Суфикс",
        capitalize: "Эгер ал бугаардан башталса, биринчи харфин чоң кыл",
        download: "Иконканы жүктөө!"
    },
    "kk-KZ": {
        prefix: "Префикс",
        suffix: "Суфикс",
        capitalize: "Егер әріптен басталса, бірінші әріпті бас әріппен жазыңыз",
        download: "Иконканы жүктеңіз!"
    },
    "mk-MK": {
        prefix: "Префикс",
        suffix: "Суфикс",
        capitalize: "Ако започнува со буква, напиши го првото слово со голема буква",
        download: "Преземи икона!"
    },
    "mn-MN": {
        prefix: "Урьдчилсан",
        suffix: "Дүгнэлт",
        capitalize: "Хэрвээ үсэгтэй эхэлж байвал, анхны үсгийг томоор бич",
        download: "Икон хуулах!"
    },
    "ru-RU": {
        prefix: "Префикс",
        suffix: "Суффикс",
        capitalize: "Если оно начинается с буквы, сделайте первую букву заглавной",
        download: "Скачать иконку!"
    },
    "sr-Cyrl-RS": {
        prefix: "Префикс",
        suffix: "Суфикс",
        capitalize: "Ако почиње словом, капитализуј прво слово",
        download: "Преузми иконку!"
    },
    "uk-UA": {
        prefix: "Префікс",
        suffix: "Суфікс",
        capitalize: "Якщо починається з літери, напишіть першу літеру з великої",
        download: "Завантажити іконку!"
    },
    "el-GR": {
        prefix: "Πρόθεμα",
        suffix: "Επίθημα",
        capitalize: "Αν αρχίζει με γράμμα, κεφαλαιοποιήστε το πρώτο γράμμα",
        download: "Κατεβάστε το εικονίδιο!"
    },
    "hy-AM": {
        prefix: "Առաջադիմություն",
        suffix: "Վերջաբան",
        capitalize: "Եթե սկսվում է տառով, մեծացրեք առաջին տառը",
        download: "Բեռնել սիմվոլը!"
    },
    "he-IL": {
        prefix: "קידומת",
        suffix: "סופית",
        capitalize: "אם זה מתחיל באות, הכנס אות גדולה ראשונה",
        download: "הורד סמל!"
    },
    "ur-PK": {
        prefix: "پیش لفظ",
        suffix: "لاحقہ",
        capitalize: "اگر یہ کسی حرف سے شروع ہوتا ہے تو پہلے حرف کو بڑے حروف میں لکھیں",
        download: "آئیکن ڈاؤن لوڈ کریں!"
    },
    "ar": {
        prefix: "بادئة",
        suffix: "لاحقة",
        capitalize: "إذا بدأت بحرف، اجعل الحرف الأول كبيرًا",
        download: "تنزيل الأيقونة!"
    },
    "fa-IR": {
        prefix: "پیشوند",
        suffix: "پسوند",
        capitalize: "اگر با حرف شروع می‌شود، حرف اول را بزرگ کنید",
        download: "دانلود آیکون!"
    },
    "ne-NP": {
        prefix: "प्रीफिक्स",
        suffix: "सफिक्स",
        capitalize: "यदि यो अक्षरले सुरु हुन्छ भने, पहिलो अक्षरलाई ठूलो बनाउनुहोस्",
        download: "आइकन डाउनलोड गर्नुहोस्!"
    },
    "mr-IN": {
        prefix: "पूर्वसूचक",
        suffix: "अंतसूचक",
        capitalize: "जर तुमच्या अक्षराने सुरूवात केली, तर पहिल्या अक्षराला मोठा करा",
        download: "आइकन डाउनलोड करा!"
    },
    "hi-IN": {
        prefix: "पूर्ववर्ती",
        suffix: "उपसर्ग",
        capitalize: "यदि यह एक अक्षर से शुरू होता है, तो पहले अक्षर को बड़े अक्षर में करें",
        download: "आइकन डाउनलोड करें!"
    },
    "as-IN": {
        prefix: "পূৰ্বৰ অংশ",
        suffix: "অংশ",
        capitalize: "যদি এটি এখন অক্ষৰে আৰম্ভ হয়, তেনেহ'লে প্ৰথম অক্ষৰখন বৃহৎ কৰক",
        download: "আইকন ডাউনলোড কৰক!"
    },
    "bn-BD": {
        prefix: "প্রিফিক্স",
        suffix: "সাফিক্স",
        capitalize: "যদি এটি একটি অক্ষর দিয়ে শুরু হয় তবে প্রথম অক্ষরকে বড় করুন",
        download: "আইকন ডাউনলোড করুন!"
    },
    "pa-Guru-IN": {
        prefix: "ਪੂਰਵਲੇਖ",
        suffix: "ਲਾਗੂ",
        capitalize: "ਜੇ ਇਹ ਅੱਖਰ ਨਾਲ ਸ਼ੁਰੂ ਹੁੰਦਾ ਹੈ, ਤਾਂ ਪਹਿਲੇ ਅੱਖਰ ਨੂੰ ਵੱਡਾ ਕਰੋ",
        download: "ਆਈਕਨ ਡਾਊਨਲੋਡ ਕਰੋ!"
    },
    "gu-IN": {
        prefix: "પૂર્વવાહી",
        suffix: "અર્થશાસ્ત્ર",
        capitalize: "જો તે અક્ષરથી શરૂ થાય તો પ્રથમ અક્ષરને મોટા બનાવો",
        download: "આઇકન ડાઉનલોડ કરો!"
    },
    "or-IN": {
        prefix: "ପ୍ରିଫିକ୍ସ",
        suffix: "ସୁଫିକ୍ସ",
        capitalize: "ଯଦି ଏହା ଏକ ଅକ୍ଷରରୁ ଆରମ୍ଭ ହୁଏ, ତେବେ ପ୍ରଥମ ଅକ୍ଷରକୁ ବଡ ରଖନ୍ତୁ",
        download: "ଆଇକନ୍‌ ଡାଉନଲୋଡ୍‌ କରନ୍ତୁ!"
    },
    "ta-IN": {
        prefix: "முன்சொல்",
        suffix: "இணைப்பு",
        capitalize: "அது எழுத்தில் தொடங்கின், முதல் எழுத்தை பெரிய எழுத்தில் மாற்றவும்",
        download: "அச்சொல்லை பதிவிறக்கம் செய்க!"
    },
    "te-IN": {
        prefix: "ప్రీఫిక్స్",
        suffix: "సఫిక్స్",
        capitalize: "అది అక్షరంతో ప్రారంభం అయితే, మొదటి అక్షరాన్ని పెద్దదిగా చేయండి",
        download: "ఐకాన్ డౌన్లోడ్ చేయండి!"
    },
    "kn-IN": {
        prefix: "ಮೂರು",
        suffix: "ಅನುಕ್ರಮ",
        capitalize: "ಅದು ಅಕ್ಷರದಿಂದ ಪ್ರಾರಂಭವಾದರೆ, ಮೊದಲ ಅಕ್ಷರವನ್ನು ದೊಡ್ಡದಾಗಿ ಮಾಡಿ",
        download: "ಐಕಾನ್ ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ!"
    },
    "ml-IN": {
        prefix: "മുൻപറഞ്ഞത്",
        suffix: "ശേഷം",
        capitalize: "അത് അക്ഷരത്തിൽ തുടങ്ങുകയാണെങ്കിൽ, ആദ്യ അക്ഷരം വലിയയാക്കി",
        download: "അയോൺ ഡൗൺലോഡ് ചെയ്യുക!"
    },
    "si-LK": {
        prefix: "පෙරපදය",
        suffix: "අනුපදය",
        capitalize: "එය අක්ෂරයකින් ආරම්භ කළහොත්, පළමු අක්ෂරය විශාල කරන්න",
        download: "ලොාකීකරණය කරන්න!"
    },
    "th-TH": {
        prefix: "คำนำ",
        suffix: "คำต่อท้าย",
        capitalize: "ถ้าเริ่มด้วยตัวอักษรให้ตัวอักษรตัวแรกเป็นตัวพิมพ์ใหญ่",
        download: "ดาวน์โหลดไอคอน!"
    },
    "lo-LA": {
        prefix: "ເຄື່ອນຄົນ",
        suffix: "ປ່ອນອັນ",
        capitalize: "ໂດຍຖ້າເລີ່ມດ້ວຍອັກສອນ ຂອງເລີ່ມສຽງດິບໃນຂອບໃນ",
        download: "ດາວເລີ່ອຄອນ!"
    },
    "my-MM": {
        prefix: "အကြောင်းအရာ",
        suffix: "အဆုံးသတ်",
        capitalize: "အက္ခရာဖြင့်စလွှတ်သည့်အခါ၊ ပထမဆုံးအက္ခရာကို အကြီးစီးရေးပါ",
        download: "အိုင်ကွန်းဒေါင်းလုပ်လုပ်ပါ!"
    },
    "ka-GE": {
        prefix: "წინადადება",
        suffix: "საფუძველი",
        capitalize: "თუ ის იწყება ასოზე, გააკეთეთ პირველი ასო დიდი",
        download: "დაამატეთ აიკონი!"
    },
    "am-ET": {
        prefix: "ቅድመ ቃል",
        suffix: "መደብ",
        capitalize: "እንደ የዕለት አይደለም፣ የመጀመሪያ ፊደል ይትወዳድር",
        download: "መልዕክት ይላኩ!"
    },
    "km-KH": {
        prefix: "គម្រូ",
        suffix: "សរុប",
        capitalize: "បើវាលើកឡើងដោយអក្សរ សូមធ្វើអក្សរដំបូងអោយធំបំផុត",
        download: "ទាញយកស្លាក!"
    },
    "zh-Hans-CN": {
        prefix: "前缀",
        suffix: "后缀",
        capitalize: "如果以字母开头则大写第一个字母",
        download: "下载图标！"
    },
    "zh-Hant-TW": {
        prefix: "前綴",
        suffix: "後綴",
        capitalize: "如果以字母開頭則大寫第一個字母",
        download: "下載圖標！"
    },
    "zh-Hant-HK": {
        prefix: "前綴",
        suffix: "後綴",
        capitalize: "如果以字母開頭則大寫第一個字母",
        download: "下載圖標！"
    },
    "ja-JP": {
        prefix: "接頭辞",
        suffix: "接尾辞",
        capitalize: "文字で始まる場合は最初の文字を大文字にする",
        download: "アイコンをダウンロード！"
    },
    "ko-KR": {
        prefix: "접두사",
        suffix: "접미사",
        capitalize: "문자로 시작하면 첫 글자를 대문자로 작성하세요",
        download: "아이콘 다운로드!"
    }
    };

    function getFullSizeImgUrl(url) {
        return toOriginalUrl(url);
    }

    // 表情簡稱格式為 :_名稱:,去掉前面的 ":_"(或 ":")與後面的 ":"
    function normalizeEmojiName(name) {
        if (!name) return name;
        return String(name).trim().replace(/^:_?/, '').replace(/:$/, '').trim();
    }

    function getIconNameFromAlt(alttext, index) {
        if (alttext === "Custom badge for members") {
            alttext = null;
        }
        alttext = normalizeEmojiName(alttext);
        return alttext || "Icon_" + String(index + 1).padStart(2, "0");
    }

    function contentTypeToExtension(contentType) {
        const mapping = {
            'image/jpeg': 'jpg',
            'image/png': 'png',
            'image/gif': 'gif',
            'image/webp': 'webp',
        };
        return mapping[contentType] || 'png';
    }

    function capitalizeFirstLetter(string) {
        return string.charAt(0).toUpperCase() + string.slice(1);
    }

    function applyPrefixSuffix(filename, prefix, suffix, capitalize) {
        if (capitalize && /[a-zA-Z]/.test(filename.charAt(0))) {
            filename = capitalizeFirstLetter(filename);
        }
        return (prefix || '') + filename + (suffix || '');
    }

    function extractUrls(imgs, prefix, suffix, capitalize, kind) {
        const urls = [];
        const metadata = []; // 用來保存alt文本、url和filename的metadata
        const filenameCount = {}; // 用來記錄每個名稱出現的次數
        const firstAppearanceMap = {}; // 用來記錄每個文件名第一次出現的index和對應的url信息

        for (let i = 0; i < imgs.snapshotLength; i++) {
            const img = imgs.snapshotItem(i);
            let originalFilename = getIconNameFromAlt(getImgLabel(img), i); // 使用原始名稱

            let finalFilename;

            // 初始化計數器
            if (!filenameCount[originalFilename]) {
                filenameCount[originalFilename] = 0; // 初始化名稱計數為 0
            }

            // 獲取當前計數
            const count = filenameCount[originalFilename];

            if (count === 0 || kind !== 'badge') {
                // 第一次出現，保留原始名稱，但記錄它的位置以便後續修改
                // 表情同名時也保留原始名稱，下載時會自動加上 _2、_3 流水號
                finalFilename = applyPrefixSuffix(originalFilename, prefix, suffix, capitalize);

                // 記錄第一次出現的位置和相關信息
                firstAppearanceMap[originalFilename] = {
                    index: i,  // 記錄第一次出現的 index
                    url: getFullSizeImgUrl(getImgSrc(img))  // 記錄對應的圖片URL
                };
            } else {
                // 重複出現，則根據計數獲取 replacementNames
                const replacementIndex = Math.min(count, replacementNames.length - 1); // 確保索引不超過範圍
                finalFilename = applyPrefixSuffix(replacementNames[replacementIndex], prefix, suffix, capitalize); // 使用替換名稱

                // 如果是第二次出現，修改第一次的文件名
                if (count === 1) {
                    const firstAppearance = firstAppearanceMap[originalFilename];
                    if (firstAppearance) {
                        // 將第一次的文件名更新為替換名稱的第一個
                        urls[firstAppearance.index].filename = applyPrefixSuffix(replacementNames[0], prefix, suffix, capitalize);
                        metadata[firstAppearance.index].altText = applyPrefixSuffix(replacementNames[0], prefix, suffix, capitalize); // 同步更新metadata的altText
                    }
                }
            }

            // 增加計數
            filenameCount[originalFilename]++;

            // 將網址和檔名推入數組
            urls.push({
                "url": getFullSizeImgUrl(getImgSrc(img)),
                "filename": finalFilename
            });

            // 保存metadata信息，包括最終的文件名
            metadata.push({
                "altText": finalFilename,
                "url": getFullSizeImgUrl(getImgSrc(img))
            });
        }
        return { urls, metadata }; // 返回圖片數據與metadata
    }

    // ================= 新增:頻道頁面按鈕 =================
    const PANEL_ID = 'yte-channel-asset-panel';
    let panelBusy = false;

    function setStatus(t) {
        const el = document.querySelector('#' + PANEL_ID + ' [data-role="status"]');
        if (el) el.textContent = t;
    }
    const CHANNEL_PATH_RE = /^\/(@[^/]+|channel\/UC[\w-]+|c\/[^/]+|user\/[^/]+)(\/|$)/;

    function getChannelBasePath() {
        const m = location.pathname.match(CHANNEL_PATH_RE);
        return m ? '/' + m[1] : null;
    }

    function getChannelName() {
        const m = location.pathname.match(CHANNEL_PATH_RE);
        if (!m) return 'unknown_channel';
        let s = m[1].replace(/^(channel|c|user)\//, '');
        try { s = decodeURIComponent(s); } catch (e) {}
        return s;
    }

    function getChannelDisplayName() {
        const sels = [
            'yt-page-header-view-model h1',
            'ytd-c4-tabbed-header-renderer #channel-name #text',
            '#channel-header #channel-name #text'
        ];
        for (const s of sels) {
            const el = document.querySelector(s);
            const t = el && el.textContent.trim();
            if (t) return t.replace(/\s+/g, ' ');
        }
        const og = document.querySelector('meta[property="og:title"]');
        if (og && og.content) return og.content.trim().replace(/\s+/g, ' ');
        return document.title.replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube$/, '').trim().replace(/\s+/g, ' ');
    }

    const channelInfoCache = {};

    // 頻道首頁 HTML 快取(頭像/橫幅與頻道名稱共用同一次抓取)
    const channelHtmlCache = {};
    function fetchChannelHtml(base) {
        if (!channelHtmlCache[base]) {
            channelHtmlCache[base] = fetch(location.origin + base, { credentials: 'include' })
                .then(r => r.text())
                .catch(e => { delete channelHtmlCache[base]; throw e; });
        }
        return channelHtmlCache[base];
    }

    async function getChannelInfo() {
        const base = getChannelBasePath();
        const urlName = getChannelName();
        if (base && channelInfoCache[base]) return channelInfoCache[base];

        let name = '';
        let handle = urlName.startsWith('@') ? urlName : '';

        if (base) {
            try {
                const html = await fetchChannelHtml(base);
                const doc = new DOMParser().parseFromString(html, 'text/html');
                const og = doc.querySelector('meta[property="og:title"]');
                if (og && og.content) name = og.content.trim();
                if (!handle) {
                    const m = html.match(/"vanityChannelUrl":"[^"]*?\/(@[^"\/]+)"/) ||
                              html.match(/"canonicalBaseUrl":"\\?\/(@[^"\/]+)"/);
                    if (m) { try { handle = decodeURIComponent(m[1]); } catch (e) { handle = m[1]; } }
                }
            } catch (e) { console.warn('getChannelInfo fetch failed', e); }
        }

        if (!name) name = getChannelDisplayName();
        if (!handle) {
            const spans = document.querySelectorAll('yt-page-header-view-model span, #channel-header span');
            for (const sp of spans) {
                const t = sp.textContent.trim();
                if (/^@[^\s]+$/.test(t)) { handle = t; break; }
            }
        }
        if (!handle) handle = urlName;

        const info = { name: name.replace(/\s+/g, ' '), handle };
        if (base) channelInfoCache[base] = info;
        console.log('[channel info]', info);
        return info;
    }

    async function getZipBaseName() {
        const info = await getChannelInfo();
        const d = sanitizeName(info.name).slice(0, 80);
        const h = sanitizeName(info.handle);
        return (d && d !== h) ? d + '-' + h : h;
    }

    function getLabels(lang) {
        if (labels[lang]) return labels[lang];
        const alias = { 'zh-TW': 'zh-Hant-TW', 'zh-HK': 'zh-Hant-HK', 'zh-CN': 'zh-Hans-CN', 'zh': 'zh-Hans-CN' };
        if (alias[lang] && labels[alias[lang]]) return labels[alias[lang]];
        const base = lang.split('-')[0];
        const k = Object.keys(labels).find(k => k === base || k.startsWith(base + '-'));
        return labels[k || 'en'];
    }

    const sleep = ms => new Promise(r => setTimeout(r, ms));

    async function waitFor(fn, timeout = 10000, step = 200) {
        const t0 = Date.now();
        while (Date.now() - t0 < timeout) {
            const v = fn();
            if (v) return v;
            await sleep(step);
        }
        return null;
    }

    function sanitizeName(name) {
        return String(name)
            .replace(/\//g, '⧸').replace(/\\/g, '＼').replace(/\?/g, '？')
            .replace(/%/g, '％').replace(/\*/g, '＊').replace(/:/g, '：')
            .replace(/\|/g, '｜').replace(/</g, '＜').replace(/>/g, '＞')
            .replace(/"/g, '＂').trim();
    }

    function toOriginalUrl(u) {
        if (!u) return null;
        if (u.startsWith('//')) u = 'https:' + u;
        if (!/(googleusercontent|ggpht)\.com/.test(u)) return u;
        return u.includes('=') ? u.replace(/=[^/]*$/, '=s0') : u + '=s0';
    }

    async function fetchBlobWithExt(url) {
        const res = await fetch(url);
        if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + url);
        const blob = await res.blob();
        const ext = contentTypeToExtension((blob.type || '').split(';')[0]);
        return { blob, ext };
    }

    // ---------- 會員徽章 / 表情 ----------
    function queryPerkContainers() {
        const r = document.evaluate("//ytd-sponsorships-perk-renderer[descendant::img]", document, null,
            XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
        const arr = [];
        for (let i = 0; i < r.snapshotLength; i++) arr.push(r.snapshotItem(i));
        return arr;
    }

    const MEMBER_BTN_KEYWORDS = [
        'join', 'become a member', '加入', '成為會員', '成为会员', 'メンバーになる', '가입',
        'see perks', 'perks', 'benefits', '查看福利', '福利', 'メンバー特典', '特典', '혜택',
        'únete', 'unirse', 'ventajas', 'beneficios',
        'rejoindre', 'rejoignez', 'avantages',
        'beitreten', 'vorteile',
        'seja membro', 'torne-se membro', 'participar', 'vantagens', 'benefícios',
        'iscriviti', 'unisciti', 'vantaggi',
        'присоединиться', 'стать участником', 'спонсор', 'преимущества',
        'dołącz', 'korzyści', 'bli medlem', 'fördelar', 'word lid', 'voordelen',
        'katıl', 'avantajlar', 'tham gia', 'quyền lợi', 'เข้าร่วม', 'สิทธิพิเศษ',
        'انضم', 'مزايا', 'הצטרף', 'הטבות', 'bergabung', 'manfaat', 'sertai'
    ];
    const MEMBER_BTN_RE = new RegExp(MEMBER_BTN_KEYWORDS.map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i');
    const CLICKABLE_SEL = 'button, a, [role="button"]';
    const ACTION_AREA_SEL = 'yt-flexible-actions-view-model, #buttons, #inner-header-container';

    function getHeaderRoots() {
        return [...document.querySelectorAll('yt-page-header-view-model, ytd-c4-tabbed-header-renderer, #channel-header')];
    }

    function getHeaderButtons() {
        const out = [];
        for (const root of getHeaderRoots()) {
            for (const el of root.querySelectorAll(CLICKABLE_SEL)) {
                if (el.closest('#' + PANEL_ID)) continue;
                if (!out.includes(el)) out.push(el);
            }
        }
        return out;
    }

    function btnText(b) {
        return (b.getAttribute('aria-label') || b.textContent || '').trim().replace(/\s+/g, ' ');
    }

    function describeEl(b) {
        return b.tagName.toLowerCase() + ':' + btnText(b).slice(0, 40);
    }

    function findJoinButton() {
        const direct = document.querySelector('#sponsor-button button, ytd-button-renderer#sponsor-button button');
        if (direct) return direct;

        const cands = getHeaderButtons();

        for (const b of cands) {
            const txt = btnText(b);
            if (txt && txt.length < 40 && MEMBER_BTN_RE.test(txt)) return b;
        }

        for (const area of document.querySelectorAll(ACTION_AREA_SEL)) {
            if (area.closest('#' + PANEL_ID)) continue;
            for (const el of area.querySelectorAll('*')) {
                if (el.children.length) continue;
                const t = (el.textContent || '').trim();
                if (t && t.length < 40 && MEMBER_BTN_RE.test(t)) {
                    const target = el.closest(CLICKABLE_SEL + ', yt-button-shape, button-view-model, yt-button-view-model') || el;
                    console.log('[member button] 以葉節點文字選到:', target.tagName, t);
                    return target;
                }
            }
        }

        const actionBtns = cands.filter(b =>
            b.closest(ACTION_AREA_SEL) &&
            !b.closest('yt-subscribe-button-view-model, ytd-subscribe-button-renderer, #subscribe-button, ytd-subscription-notification-toggle-button-renderer') &&
            !b.hasAttribute('aria-haspopup') &&
            btnText(b));
        if (actionBtns.length === 1) {
            console.log('[member button] 以結構備援選到:', describeEl(actionBtns[0]));
            return actionBtns[0];
        }

        console.log('[member button] 找不到。標題區可點擊元素:', cands.map(describeEl));
        const area = document.querySelector(ACTION_AREA_SEL);
        if (area) console.log('[member button] 操作列 HTML:', area.outerHTML.slice(0, 4000));
        return null;
    }

    function closePerkDialog() {
        const sels = [
            'ytd-sponsorships-offer-renderer #dismiss-button button',
            'ytd-sponsorships-offer-renderer #close-button button',
            'ytd-sponsorships-offer-renderer yt-icon-button#close-button',
            'ytd-popup-container tp-yt-paper-dialog #close-button',
            'ytd-popup-container yt-icon-button#close-button'
        ];
        for (const s of sels) {
            const el = document.querySelector(s);
            if (el) { el.click(); return; }
        }
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true }));
    }

    // ---- youtubei 回應記錄(下載期間才啟用,備援資料來源) ----
    const NAME_CACHE_KEY = 'ytAssetEmojiNames2';
    let netRecording = false;
    const netBodies = [];

    (function hookFetch() {
        if (window.top !== window.self) return; // 聊天室 iframe 不需要
        const W = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
        const orig = W.fetch;
        W.fetch = async function (...args) {
            const res = await orig.apply(this, args);
            try {
                if (netRecording) {
                    const a0 = args[0];
                    const url = typeof a0 === 'string' ? a0 : (a0 && a0.url) || '';
                    if (/youtubei\/v1\//.test(url)) {
                        res.clone().text().then(t => {
                            if (/ggpht|googleusercontent/.test(t)) {
                                netBodies.push(t);
                                if (netBodies.length > 12) netBodies.shift();
                            }
                        }).catch(() => {});
                    }
                }
            } catch (e) {}
            return res;
        };
    })();

    // ---- 表情名稱快取(以圖片識別碼為鍵,存在 Tampermonkey 儲存空間) ----
    const NAME_CACHE_MAX = 5000; // 上限筆數,超過時從最舊的開始刪

    function loadNameCache() {
        try {
            const o = GM_getValue(NAME_CACHE_KEY, {});
            return (o && typeof o === 'object') ? o : {};
        } catch (e) { return {}; }
    }

    function saveNameCache(map) {
        const o = loadNameCache();
        // 先刪再加,讓這次看到的名稱排到最後(視為最新)
        map.forEach((v, k) => { delete o[k]; o[k] = v; });
        const keys = Object.keys(o);
        for (let i = 0; i < keys.length - NAME_CACHE_MAX; i++) delete o[keys[i]];
        try { GM_setValue(NAME_CACHE_KEY, o); } catch (e) {}
    }

    // 舊版(1.1 以前)存在 YouTube 網域 localStorage 的快取:搬過來後刪除
    (function migrateNameCache() {
        try {
            const old = localStorage.getItem(NAME_CACHE_KEY);
            if (!old) return;
            const parsed = JSON.parse(old);
            if (parsed && typeof parsed === 'object') {
                const cur = loadNameCache();
                // 已在新快取裡的名稱較新,不覆蓋
                saveNameCache(new Map(Object.entries(parsed).filter(([k]) => !(k in cur))));
            }
            localStorage.removeItem(NAME_CACHE_KEY);
            console.log('[emoji] 已將舊的表情名稱快取搬到 Tampermonkey 儲存空間');
        } catch (e) {}
    })();

    // 在影片留言框或直播聊天室打開表情選單時,自動記住頻道自訂表情的名稱
    const PICKER_SEL = 'yt-emoji-picker-renderer';

    function pickerOpen() {
        for (const p of document.querySelectorAll(PICKER_SEL)) {
            if (p.getClientRects().length) return true;
        }
        return false;
    }

    function harvestEmojiPicker() {
        if (!cfg.harvest) return;
        const found = new Map();
        for (const img of document.querySelectorAll(PICKER_SEL + ' img')) {
            const src = img.currentSrc || img.src || '';
            if (!/ggpht|googleusercontent/.test(src)) continue;
            const inCustom = !!img.closest('[class*="CATEGORY_TYPE_CUSTOM"]');
            const name = (img.getAttribute('aria-label') || img.alt || img.getAttribute('shared-tooltip-text') || img.title || '').trim();
            if (!name) continue;
            if (!inCustom && !/^:.+:$/.test(name)) continue;
            found.set(imgKey(src), name);
        }
        if (!found.size) return;
        const cache = loadNameCache();
        let fresh = 0;
        found.forEach((v, k) => { if (cache[k] !== v) fresh++; });
        if (fresh) {
            saveNameCache(found);
            console.log('[emoji] 已記住表情名稱', fresh, '個(共看到', found.size, '個)');
        }
    }
    // 只在操作表情選單時才收集(點擊後檢查選單是否開啟、在選單內捲動),不常駐輪詢
    let harvestTimer = null;
    function scheduleHarvest(delay) {
        if (harvestTimer) return;
        harvestTimer = setTimeout(() => { harvestTimer = null; harvestEmojiPicker(); }, delay);
    }
    document.addEventListener('click', () => {
        // 選單開啟與圖片載入需要一點時間,分兩次檢查
        setTimeout(() => { if (pickerOpen()) scheduleHarvest(0); }, 800);
        setTimeout(() => { if (pickerOpen()) scheduleHarvest(0); }, 2500);
    }, true);
    document.addEventListener('scroll', e => {
        const t = e.target;
        if (t && t.nodeType === 1 && t.closest(PICKER_SEL)) scheduleHarvest(600);
    }, true);

    function logPerkDiagnostics() {
        const tags = {};
        document.querySelectorAll('*').forEach(el => {
            const t = el.tagName.toLowerCase();
            if (/sponsor|member|perk|offer|chip/.test(t)) tags[t] = (tags[t] || 0) + 1;
        });
        const imgs = [...document.querySelectorAll('img')]
            .filter(i => /ggpht|googleusercontent/.test(getImgSrc(i)))
            .slice(0, 40)
            .map(i => ({ alt: i.alt, parent: i.parentElement && i.parentElement.tagName.toLowerCase(), w: i.naturalWidth }));
        const clickable = [...document.querySelectorAll('ytd-browse ' + CLICKABLE_SEL.split(', ').join(', ytd-browse '))]
            .map(describeEl).filter(x => x.length > 4).slice(0, 40);
        console.log('[perk diag]', location.href, JSON.stringify(tags), JSON.stringify(imgs), JSON.stringify(clickable));
    }

    function snapshotOf(arr) {
        return { snapshotLength: arr.length, snapshotItem: i => arr[i] };
    }

    function containerSources(list) {
        return list.map((c, idx) => ({
            kind: classifyPerk(c),
            title: perkTitle(c),
            idx,
            root: c,
            getImgs: () => document.evaluate('.//img', c, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null)
        }));
    }

    const PERK_CHIP_RE = {
        emoji: /emoji|表情|絵文字|이모지|эмодзи/i,
        badge: /badge|loyalty|徽章|徽標|徽标|バッジ|배지|뱃지|значок/i
    };

    function findByText(re) {
        const scopes = document.querySelectorAll('ytd-browse');
        for (const root of (scopes.length ? scopes : [document.body])) {
            for (const el of root.querySelectorAll('*')) {
                if (el.children.length) continue;
                if (el.closest('#' + PANEL_ID + ', ytd-popup-container')) continue;
                const t = (el.textContent || '').trim();
                if (!t || t.length > 40 || !re.test(t)) continue;
                const target = el.closest(CLICKABLE_SEL + ', yt-chip-cloud-chip-renderer, chip-view-model, yt-button-shape, button-view-model, yt-button-view-model');
                if (target) return target;
            }
        }
        return null;
    }

    function findInPopup(re) {
        const pc = document.querySelector('ytd-popup-container');
        if (!pc) return null;
        for (const el of pc.querySelectorAll('*')) {
            if (el.children.length) continue;
            const t = (el.textContent || '').trim();
            if (!t || t.length > 40 || !re.test(t)) continue;
            return el.closest('ytd-menu-service-item-renderer, tp-yt-paper-item, [role="menuitem"], a, button, yt-list-item-view-model') || el;
        }
        return null;
    }

    function findPerkChip(kind) {
        return findByText(PERK_CHIP_RE[kind]);
    }

    function getImgLabel(img) {
        if (!img.closest) return img.alt || '';
        const own = img.alt || img.title || img.getAttribute('aria-label');
        if (own && own.trim()) return own.trim();
        let el = img.parentElement;
        for (let k = 0; k < 3 && el; k++, el = el.parentElement) {
            const t = (el.getAttribute('aria-label') || el.getAttribute('title') || '').trim();
            if (t && t.length <= 40) return t;
        }
        return '';
    }

    function nearbyText(img) {
        let el = img.parentElement;
        for (let k = 0; k < 4 && el; k++, el = el.parentElement) {
            if (el.querySelectorAll('img').length > 1) break;
            const t = (el.textContent || '').trim().replace(/\s+/g, ' ');
            if (t && t.length <= 20) return t;
        }
        return '';
    }

    // 圖片識別碼:去掉網域(ggpht.com / googleusercontent.com 是同一份圖)與尺寸參數
    function imgKey(src) {
        return src.replace(/^(https?:)?\/\/[^/]+\//, '').split('=')[0];
    }

    const isBadgeSrc = src => /=s\d+-k-nd/.test(src);
    const isEmojiSrc = src => /=w\d+-h\d+/.test(src);

    // ================= 優先:直接解析會員頁資料 =================
    function scanJsonArray(text, start) {
        let depth = 0, inStr = false, esc = false;
        for (let i = start; i < text.length; i++) {
            const c = text[i];
            if (inStr) {
                if (esc) esc = false;
                else if (c === '\\') esc = true;
                else if (c === '"') inStr = false;
                continue;
            }
            if (c === '"') inStr = true;
            else if (c === '[' || c === '{') depth++;
            else if (c === ']' || c === '}') {
                depth--;
                if (depth === 0) return text.slice(start, i + 1);
            }
        }
        return null;
    }

    function parsePerksFromText(text) {
        const out = [];
        let from = 0;
        while (true) {
            const idx = text.indexOf('"perks":[', from);
            if (idx < 0) break;
            from = idx + 9;
            const arrStr = scanJsonArray(text, idx + 8);
            if (!arrStr) continue;
            try { out.push(JSON.parse(arrStr)); } catch (e) {}
        }
        return out;
    }

    function jsonText(v) {
        if (!v) return '';
        if (typeof v === 'string') return v.trim();
        if (typeof v !== 'object') return '';
        if (v.content) return jsonText(v.content);
        if (v.simpleText) return String(v.simpleText).trim();
        if (v.text) return jsonText(v.text);
        if (Array.isArray(v.runs)) return v.runs.map(r => r.text || '').join('').trim();
        if (v.accessibilityData && v.accessibilityData.label) return String(v.accessibilityData.label).trim();
        if (v.accessibility) return jsonText(v.accessibility);
        return '';
    }

    function jsonNodeName(o) {
        if (!o || typeof o !== 'object') return '';
        for (const k of ['title', 'label', 'name', 'text', 'altText', 'tooltip', 'accessibilityText', 'accessibility']) {
            const t = jsonText(o[k]);
            if (t) return t;
        }
        return '';
    }

    function walkSources(node, path, parentObj, out) {
        if (Array.isArray(node)) {
            node.forEach(v => walkSources(v, path, parentObj, out));
        } else if (node && typeof node === 'object') {
            if (Array.isArray(node.sources) && node.sources.some(x => x && x.url)) {
                out.push({ path, node, parent: parentObj });
                return;
            }
            for (const [k, v] of Object.entries(node)) walkSources(v, path + '/' + k, node, out);
        }
    }

    function perkImagesFromJson(perks, kind) {
        const res = [];
        const seen = new Set();
        for (const perk of perks) {
            if (!perk || typeof perk !== 'object') continue;
            const title = jsonText(perk.title);
            const pk = PERK_CHIP_RE.emoji.test(title) ? 'emoji' : PERK_CHIP_RE.badge.test(title) ? 'badge' : null;
            const found = [];
            walkSources(perk, '', perk, found);
            for (const f of found) {
                const k = pk || (/emoji/i.test(f.path) ? 'emoji' : /badge/i.test(f.path) ? 'badge' : null);
                if (k !== kind) continue;
                const srcs = f.node.sources.filter(x => x && x.url);
                const best = srcs.reduce((a, b) => ((b.width || 0) > (a.width || 0) ? b : a));
                const url = toOriginalUrl(best.url);
                const key = imgKey(url);
                if (seen.has(key)) continue;
                seen.add(key);
                let name = jsonNodeName(f.node) || (f.parent && f.parent !== perk ? jsonNodeName(f.parent) : '');
                if (name === title) name = '';
                res.push({ alt: name, src: url, currentSrc: url, getAttribute: () => null });
            }
        }
        if (kind === 'badge' && res.length && res.every(a => !a.alt)) {
            res.forEach((a, i) => { a.alt = replacementNames[Math.min(i, replacementNames.length - 1)]; });
        }
        return res;
    }

    // ---------- 「⋮ → 變更級別」畫面(多等級會員適用) ----------
    const CHANGE_LEVEL_RE = /變更級別|更改級別|變更等級|更改等級|change (?:level|tier)|レベルを変更|등급 변경|cambiar de nivel/i;
    const MORE_BTN_RE = /更多|more actions|more options|その他|더보기/i;
    // 影片、播放清單、貼文、留言等清單項目上的「⋮」不是目標
    const MORE_BTN_EXCLUDE = 'ytd-rich-item-renderer, ytd-grid-video-renderer, ytd-video-renderer, ytd-compact-video-renderer, ytd-playlist-renderer, ytd-grid-playlist-renderer, yt-lockup-view-model, ytm-shorts-lockup-view-model, ytd-reel-item-renderer, ytd-backstage-post-thread-renderer, ytd-post-renderer, ytd-comment-thread-renderer, ytd-comment-view-model';
    const MEMBER_AREA_SEL = 'ytd-sponsorships-offer-renderer, ytd-sponsorships-tier-renderer, [class*="sponsor"], [class*="membership"]';

    function findMoreButtons() {
        const out = [];
        for (const root of document.querySelectorAll('ytd-browse')) {
            if (root.hasAttribute('hidden')) continue; // SPA 保留的舊頁面
            for (const b of root.querySelectorAll('button, [role="button"]')) {
                if (b.closest('#' + PANEL_ID)) continue;
                if (b.closest(MORE_BTN_EXCLUDE)) continue;
                const t = (b.getAttribute('aria-label') || '').trim();
                if (t && MORE_BTN_RE.test(t)) out.push(b);
            }
        }
        // 會員相關區塊內的按鈕優先,最多試 5 個
        const inMember = b => (b.closest(MEMBER_AREA_SEL) ? 1 : 0);
        out.sort((a, b) => inMember(b) - inMember(a));
        return out.slice(0, 5);
    }

    async function openChangeLevelItem() {
        let cl = findByText(CHANGE_LEVEL_RE) || findInPopup(CHANGE_LEVEL_RE);
        if (cl) return cl;
        const btns = await waitFor(() => { const l = findMoreButtons(); return l.length ? l : null; }, 8000);
        for (const mb of (btns || [])) {
            mb.click();
            cl = await waitFor(() => findInPopup(CHANGE_LEVEL_RE), 2500);
            if (cl) return cl;
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true }));
            await sleep(300);
        }
        return null;
    }

    function findTierItems() {
        const root = document.querySelector('ytd-sponsorships-offer-renderer') || document.querySelector('ytd-popup-container');
        if (!root) return [];
        return [...root.querySelectorAll('button.offer-overview-item, #tier-overview button')];
    }

    function countDialogImgs() {
        return queryPerkContainers().reduce((n, c) => n + c.querySelectorAll('img').length, 0);
    }

    // 等彈窗內容穩定(切換級別後圖片數量不再變動)
    async function settleDialog() {
        let last = -1, stable = 0;
        for (let k = 0; k < 16 && stable < 3; k++) {
            await sleep(300);
            const n = countDialogImgs();
            if (n === last) stable++; else { stable = 0; last = n; }
        }
    }

    async function loadDialogImages() {
        const containers = queryPerkContainers();
        for (let round = 0; round < 4; round++) {
            let missing = 0;
            for (const c of containers) {
                for (const img of c.querySelectorAll('img')) {
                    if (!getImgSrc(img)) {
                        missing++;
                        img.scrollIntoView({ block: 'center' });
                        await sleep(80);
                    }
                }
            }
            if (!missing) break;
            await sleep(500);
        }
    }

    async function harvestEmojiNames(map, list) {
        await settleDialog();
        await loadDialogImages();
        let imgsTotal = 0, named = 0, noSrc = 0;
        for (const c of queryPerkContainers()) {
            if (classifyPerk(c) !== 'emoji') continue;
            for (const img of c.querySelectorAll('img')) {
                const src = getImgSrc(img);
                if (!src) { noSrc++; continue; }
                imgsTotal++;
                const name = getImgLabel(img);
                if (!name) continue;
                named++;
                const key = imgKey(src);
                if (!map.has(key)) { map.set(key, name); list.push({ key, name }); }
            }
        }
        return { imgsTotal, named, noSrc };
    }

    // needKeys:還缺名稱的圖片識別碼。找齊就停止;沒找齊會再多輪切換級別重試
    async function namesViaChangeLevelUI(needKeys) {
        let dialog = queryPerkContainers().length > 0;
        let cleanup;

        if (!dialog) {
            const btn = findJoinButton();
            if (!btn) return null;
            const startUrl = location.href;
            const style = document.createElement('style');
            style.textContent = 'ytd-popup-container, tp-yt-iron-overlay-backdrop { opacity: 0 !important; }';
            document.head.appendChild(style);
            cleanup = async () => {
                if (dialog) { closePerkDialog(); await sleep(400); }
                for (let t = 0; t < 3 && location.href !== startUrl; t++) {
                    const cur = location.href;
                    history.back();
                    await waitFor(() => location.href !== cur, 3000);
                    await sleep(400);
                }
                setTimeout(() => style.remove(), 600);
            };

            setStatus('嘗試從「變更級別」畫面取得表情名稱…');
            btn.click();
            const first = await waitFor(() => queryPerkContainers().length ? 'dialog' : (location.href !== startUrl ? 'nav' : null), 12000);
            if (!first) { dialog = true; await cleanup(); return null; }
            if (first === 'dialog') {
                dialog = true;
                await sleep(800);
            } else {
                await sleep(800);
                const cl = await openChangeLevelItem();
                if (!cl) {
                    console.log('[offer] 會員資格頁找不到「變更級別」(可能只有單一等級)');
                    await cleanup();
                    return null;
                }
                dialog = true;
                cl.click();
                await waitFor(() => queryPerkContainers().length ? true : null, 12000);
                await sleep(800);
            }
        }

        const map = new Map();
        const list = [];
        const complete = () => !needKeys || !needKeys.size || [...needKeys].every(k => map.has(k));

        const r0 = await harvestEmojiNames(map, list);
        console.log('[offer] 目前級別:有圖片來源 ' + r0.imgsTotal + ' 張(未載入 ' + r0.noSrc + ' 張),帶名稱 ' + r0.named + ' 個');

        for (let pass = 0; pass < 3 && !complete(); pass++) {
            const tiers = findTierItems();
            if (!tiers.length) break;
            for (const t of tiers) {
                if (pass === 0 && /selected/.test(t.className || '')) continue;
                try { t.click(); } catch (e) {}
                const r = await harvestEmojiNames(map, list);
                console.log('[offer] 第 ' + (pass + 1) + ' 輪切換級別:有圖片來源 ' + r.imgsTotal + ' 張(未載入 ' + r.noSrc + ' 張),累計名稱 ' + list.length + ' 個');
                if (complete()) break;
            }
        }

        if (needKeys && needKeys.size) {
            const lack = [...needKeys].filter(k => !map.has(k));
            if (lack.length) console.log('[offer] 仍缺名稱的圖片 ID(' + lack.length + '):', lack.slice(0, 10));
        }
        if (cleanup) await cleanup();
        console.log('[offer] 從「變更級別」畫面讀到名稱共', list.length, '個');
        return list.length ? { map, list } : null;
    }

    async function applyEmojiNames(arr) {
        const cache = loadNameCache();
        arr.forEach(a => { const n = cache[imgKey(a.src)]; if (!a.alt && n) a.alt = n; });
        const missing = () => arr.filter(a => !a.alt);
        if (!missing().length) { console.log('[emoji] 名稱全部來自本機快取'); return; }
        const before = arr.length - missing().length;

        const need = new Set(missing().map(a => imgKey(a.src)));
        const offer = await namesViaChangeLevelUI(need);
        if (offer && offer.list.length) {
            for (const a of arr) {
                const n = offer.map.get(imgKey(a.src));
                if (!a.alt && n) a.alt = n;
            }
            const toSave = new Map();
            arr.forEach(a => { if (a.alt) toSave.set(imgKey(a.src), a.alt); });
            saveNameCache(toSave);
        }
        console.log('[emoji] 名稱:快取 ' + before + ' 個,本次新增 ' + (arr.length - missing().length - before) + ' 個,共 ' + (arr.length - missing().length) + '/' + arr.length);
        if (missing().length) {
            console.log('[emoji] 仍有 ' + missing().length + ' 個沒有名稱。單一等級頻道請先到該頻道任一支影片的留言框,或直播聊天室,點開表情選單一次,腳本會自動記住名稱。');
        }
    }

    async function perksFromMembership(kind) {
        const base = getChannelBasePath();
        const texts = [];
        if (base) {
            try {
                texts.push(await (await fetch(location.origin + base + '/membership', { credentials: 'include' })).text());
            } catch (e) { console.warn('fetch membership failed', e); }
        }
        texts.push(...netBodies);

        const summary = [];
        for (const t of texts) {
            for (const perks of parsePerksFromText(t)) {
                summary.push(perks.map(p => ({ title: jsonText(p && p.title), keys: p ? Object.keys(p) : [] })));
                const arr = perkImagesFromJson(perks, kind);
                if (arr.length) {
                    if (kind === 'emoji') await applyEmojiNames(arr);
                    console.log('[perk json] ' + kind + ' 共 ' + arr.length + ' 張,名稱樣本:', arr.slice(0, 5).map(a => a.alt));
                    return arr;
                }
            }
        }
        console.log('[perk json] 未取得 ' + kind + ',perks 摘要:', JSON.stringify(summary));
        return null;
    }

    // ================= 備援:開彈窗讀取 DOM =================
    function findPopupImages() {
        const pc = document.querySelector('ytd-popup-container');
        if (!pc) return null;
        const imgs = [...pc.querySelectorAll('img')].filter(i =>
            /ggpht|googleusercontent/.test(getImgSrc(i)) &&
            !i.closest('yt-avatar-shape, yt-decorated-avatar-view-model, #avatar') &&
            !(i.offsetWidth > 100));
        return imgs.length ? { root: pc, imgs } : null;
    }

    function findScroller(root) {
        let best = null;
        for (const el of root.querySelectorAll('*')) {
            if (el.scrollHeight <= el.clientHeight + 20) continue;
            const oy = getComputedStyle(el).overflowY;
            if (oy !== 'auto' && oy !== 'scroll') continue;
            if (!el.querySelector('img')) continue;
            if (!best || el.scrollHeight > best.scrollHeight) best = el;
        }
        return best;
    }

    async function collectPopupImages(kind) {
        const seen = new Map();
        const grab = () => {
            const p = findPopupImages();
            if (!p) return;
            for (const img of p.imgs) {
                const src = getImgSrc(img);
                const key = imgKey(src);
                if (!seen.has(key)) {
                    const label = getImgLabel(img) || (kind === 'badge' ? nearbyText(img) : '');
                    seen.set(key, { alt: label, src, currentSrc: src, getAttribute: () => null });
                }
            }
        };
        grab();
        const pc = document.querySelector('ytd-popup-container');
        const sc = pc && findScroller(pc);
        if (sc) {
            sc.scrollTop = 0;
            await sleep(300);
            grab();
            for (let k = 0; k < 80; k++) {
                const before = sc.scrollTop;
                sc.scrollTop = before + Math.max(120, sc.clientHeight * 0.8);
                await sleep(250);
                grab();
                if (sc.scrollTop === before || sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2) {
                    await sleep(400);
                    grab();
                    break;
                }
            }
        }

        const all = [...seen.values()];
        let arr = all.filter(a => kind === 'badge' ? isBadgeSrc(a.src) : isEmojiSrc(a.src));
        if (!arr.length && all.length) {
            console.warn('[popup imgs] 依圖片規格無法分類,改用全部圖片');
            arr = all;
        }
        console.log('[popup imgs] 全部', all.length, ',本次(' + kind + ')', arr.length);
        if (kind === 'badge') {
            arr.forEach((a, i) => { if (!a.alt) a.alt = replacementNames[Math.min(i, replacementNames.length - 1)]; });
        }
        return arr;
    }

    async function openPerks(kind) {
        const kindName = kind === 'badge' ? '會員徽章' : '自訂表情符號';
        let list = queryPerkContainers();
        if (list.length) return { sources: containerSources(list), close: async () => {} };

        setStatus('讀取會員資料…');
        const jsonImgs = await perksFromMembership(kind);
        if (jsonImgs) {
            return {
                sources: [{ kind, title: kindName, idx: 0, root: document.createElement('div'), getImgs: () => snapshotOf(jsonImgs) }],
                close: async () => {}
            };
        }

        const btn = findJoinButton();
        if (!btn) {
            const texts = getHeaderButtons().map(describeEl);
            throw new Error('找不到「加入 / 查看福利」按鈕(此頻道可能沒有開啟會員,或介面語言尚未支援)。標題區元素:' + (texts.join(' | ') || '無') + '(詳見 Console 的 [member button])');
        }

        const startUrl = location.href;
        const style = document.createElement('style');
        style.textContent = 'ytd-popup-container, tp-yt-iron-overlay-backdrop { opacity: 0 !important; }';
        document.head.appendChild(style);

        netBodies.length = 0;
        netRecording = true;

        let dialogOpened = false;
        const cleanup = async () => {
            netRecording = false;
            if (dialogOpened) { closePerkDialog(); await sleep(400); }
            for (let t = 0; t < 3 && location.href !== startUrl; t++) {
                const cur = location.href;
                history.back();
                await waitFor(() => location.href !== cur, 3000);
                await sleep(400);
            }
            setTimeout(() => style.remove(), 600);
        };

        btn.click();
        const first = await waitFor(() => {
            const l = queryPerkContainers();
            if (l.length) return { type: 'containers', l };
            if (location.href !== startUrl) return { type: 'nav' };
            return null;
        }, 12000);

        if (!first) {
            logPerkDiagnostics();
            dialogOpened = true;
            await cleanup();
            throw new Error('等待會員彈窗逾時(可能未登入,或此頻道沒有會員徽章/表情)。');
        }

        if (first.type === 'containers') {
            dialogOpened = true;
            await sleep(800);
            return { sources: containerSources(first.l), close: cleanup };
        }

        const chip = await waitFor(() => findPerkChip(kind), 12000);
        if (!chip) {
            logPerkDiagnostics();
            await cleanup();
            throw new Error('在會員資格頁面找不到「' + kindName + '」入口(詳見 Console 的 [perk diag])。');
        }
        dialogOpened = true;
        chip.click();

        const second = await waitFor(() => {
            const l = queryPerkContainers();
            if (l.length) return { type: 'containers', l };
            if (findPopupImages()) return { type: 'popup' };
            return null;
        }, 12000);

        if (!second) {
            logPerkDiagnostics();
            await cleanup();
            throw new Error('點進「' + kindName + '」後沒有出現圖片清單(詳見 Console 的 [perk diag])。');
        }
        await sleep(1000);

        if (second.type === 'containers') {
            return { sources: containerSources(queryPerkContainers()), close: cleanup };
        }

        const collected = await collectPopupImages(kind);
        return {
            sources: [{
                kind, title: kindName, idx: 0, root: document.querySelector('ytd-popup-container'),
                getImgs: () => snapshotOf(collected)
            }],
            close: cleanup
        };
    }

    function getImgSrc(img) {
        const c = [img.currentSrc, img.src, img.getAttribute('data-src'), img.getAttribute('data-thumb')];
        return c.find(s => s && /^(https?:)?\/\//.test(s)) || '';
    }

    async function fetchWithFallback(url) {
        const cands = [url];
        if (/=s0$/.test(url)) {
            const b = url.replace(/=s0$/, '');
            cands.push(b + '=s512', b + '=s256', b + '=s128', b);
        }
        let last;
        for (const u of cands) {
            for (let t = 0; t < 2; t++) {
                try { return await fetchBlobWithExt(u); }
                catch (e) { last = e; await sleep(300); }
            }
        }
        throw last;
    }

    async function runPool(items, limit, worker) {
        let i = 0;
        await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
            while (i < items.length) await worker(items[i++]);
        }));
    }

    async function forceLoadImages(list) {
        for (let round = 0; round < 4; round++) {
            let missing = 0;
            for (const c of list) {
                for (const img of c.querySelectorAll('img')) {
                    if (!getImgSrc(img)) {
                        missing++;
                        img.scrollIntoView({ block: 'center' });
                        await sleep(80);
                    }
                }
            }
            if (!missing) break;
            await sleep(500);
        }
    }

    function perkTitle(c) {
        const t = c.querySelector('#title');
        return (t ? t.textContent : '').trim();
    }

    function classifyPerk(c) {
        const title = perkTitle(c);
        const isE = /emoji|表情|絵文字|이모지|эмодзи/i.test(title);
        const isB = /badge|loyalty|徽章|徽標|徽标|バッジ|배지|뱃지/i.test(title);
        if (isE && !isB) return 'emoji';
        if (isB && !isE) return 'badge';
        const alts = [...c.querySelectorAll('img')].map(i => i.alt);
        return alts.some(a => a === 'Custom badge for members') ? 'badge' : 'emoji';
    }

    async function downloadMembershipAssets(kind, prefix, suffix, capitalize, setStatus) {
        const kindName = kind === 'badge' ? '會員徽章' : '自訂表情符號';
        const channelName = getChannelName();
        const zipBase = await getZipBaseName();
        const { sources, close } = await openPerks(kind);

        let groups;
        try {
            await forceLoadImages(sources.map(x => x.root));
            console.log('[perk sections]', sources.map(a => ({ title: a.title, kind: a.kind })));

            groups = sources.filter(a => a.kind === kind).map(a => {
                const header = a.title.split(' ').slice(0, 2).join(' ') || (kind + '_' + a.idx);
                return { header, ...extractUrls(a.getImgs(), prefix, suffix, capitalize, kind) };
            });
        } finally {
            await close();
        }

        if (!groups.length) throw new Error('此頻道沒有「' + kindName + '」區塊(詳見 Console 的 [perk sections])。');

        const JSZip = window.__yteJSZip;
        const zip = new JSZip();
        JSZip.defaults.date = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
        const failures = [];
        let ok = 0, done = 0;
        const total = groups.reduce((n, g) => n + g.urls.length, 0);
        const usedFolders = {};

        for (const g of groups) {
            let fname = sanitizeName(channelName + '-' + g.header);
            usedFolders[fname] = (usedFolders[fname] || 0) + 1;
            if (usedFolders[fname] > 1) fname += '_' + usedFolders[fname];
            const folder = zip.folder(fname);
            folder.file('metadata.json', JSON.stringify(g.metadata, null, 2));
            const usedNames = {};

            await runPool(g.urls, 6, async item => {
                try {
                    if (!item.url) throw new Error('沒有有效的圖片網址(圖片未載入)');
                    const { blob, ext } = await fetchWithFallback(item.url);
                    let base = sanitizeName(item.filename);
                    usedNames[base + '.' + ext] = (usedNames[base + '.' + ext] || 0) + 1;
                    if (usedNames[base + '.' + ext] > 1) base += '_' + usedNames[base + '.' + ext];
                    folder.file(base + '.' + ext, blob);
                    ok++;
                } catch (e) {
                    failures.push({ name: item.filename, url: item.url, error: String(e && e.message || e) });
                    console.error('[download failed]', item.filename, item.url, e);
                }
                setStatus(kindName + ' 下載中 ' + (++done) + '/' + total + '…');
            });
        }

        if (failures.length) {
            zip.file('failed.txt', failures.map(f => `${f.name}\t${f.url}\t${f.error}`).join('\n'));
        }
        if (!ok) throw new Error('沒有成功下載任何圖片(見 Console)。');
        setStatus('壓縮中…');
        const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
        saveAs(blob, zipBase + '-' + (kind === 'badge' ? 'badges' : 'emojis') + '.zip');
        setStatus(`${kindName} 完成:成功 ${ok},失敗 ${failures.length}` + (failures.length ? '(見 failed.txt)' : ''));
    }

    // ---------- 頭像 / 橫幅 ----------
    async function getChannelImageUrls() {
        const out = { avatar: null, banner: null };
        const base = getChannelBasePath();

        try {
            const html = await fetchChannelHtml(base);
            const og = html.match(/<meta property="og:image" content="([^"]+)"/);
            if (og) out.avatar = og[1];

            const pick = re => {
                const m = html.match(re);
                if (!m) return null;
                const urls = [...m[1].matchAll(/"url":"([^"]+)"/g)].map(x => {
                    try { return JSON.parse('"' + x[1] + '"'); } catch (e) { return x[1]; }
                });
                return urls.length ? urls[urls.length - 1] : null;
            };
            out.banner =
                pick(/"banner":\{"imageBannerViewModel":\{"image":\{"sources":\[(.*?)\]/s) ||
                pick(/"banner":\{"thumbnails":\[(.*?)\]/s);
        } catch (e) { console.warn('fetch channel html failed', e); }

        if (!out.avatar) {
            const img = document.querySelector(
                'yt-page-header-view-model yt-decorated-avatar-view-model img, yt-page-header-view-model img.yt-core-image, #channel-header-container #avatar img');
            if (img && img.src) out.avatar = img.src;
        }
        if (!out.banner) {
            const img = document.querySelector(
                'yt-page-header-view-model yt-image-banner-view-model img, ytd-c4-tabbed-header-renderer #banner img, #channel-header #banner img');
            if (img && img.src) out.banner = img.src;
        }
        out.avatar = toOriginalUrl(out.avatar);
        out.banner = toOriginalUrl(out.banner);
        return out;
    }

    async function downloadChannelImage(kind, setStatus) {
        setStatus('取得圖片網址…');
        const urls = await getChannelImageUrls();
        const url = urls[kind];
        if (!url) throw new Error(kind === 'banner' ? '此頻道沒有橫幅圖片。' : '找不到頭像。');
        const zipBase = await getZipBaseName();
        const { blob, ext } = await fetchBlobWithExt(url);
        saveAs(blob, sanitizeName(zipBase + '-' + kind) + '.' + ext);
        setStatus(kind === 'banner' ? '橫幅已下載' : '頭像已下載');
    }

    // ---------- 面板 ----------
    function buildPanel() {
        const panel = document.createElement('div');
        panel.id = PANEL_ID;
        panel.dataset.path = getChannelBasePath();
        panel.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:12px 0;font-size:13px;';

        const dark = document.documentElement.hasAttribute('dark');
        const fg = dark ? '#fff' : '#0f0f0f';
        const btnBg = dark ? 'rgba(255,255,255,.1)' : 'rgba(0,0,0,.05)';

        const mkBtn = (text, handler) => {
            const b = document.createElement('button');
            b.textContent = text;
            b.style.cssText = `padding:0 14px;height:32px;border:none;border-radius:16px;cursor:pointer;background:${btnBg};color:${fg};font-size:13px;font-weight:500;`;
            b.addEventListener('click', async () => {
                if (panelBusy) return;
                panelBusy = true;
                const setAll = v => document.querySelectorAll('#' + PANEL_ID + ' button').forEach(x => x.disabled = v);
                setAll(true);
                try { await handler(); }
                catch (e) { console.error(e); setStatus('錯誤:' + e.message); }
                finally { panelBusy = false; setAll(false); }
            });
            return b;
        };
        const mkInput = ph => {
            const i = document.createElement('input');
            i.placeholder = ph;
            i.style.cssText = `width:80px;height:28px;padding:0 6px;border-radius:6px;border:1px solid #888;background:transparent;color:${fg};`;
            return i;
        };

        const lang = document.documentElement.lang || 'en';
        const L = getLabels(lang);
        const prefixInput = mkInput(L.prefix);
        const suffixInput = mkInput(L.suffix);
        const capLabel = document.createElement('label');
        capLabel.style.color = fg;
        const capBox = document.createElement('input');
        capBox.type = 'checkbox';
        capLabel.append(capBox, ' ' + L.capitalize);

        const status = document.createElement('span');
        status.style.color = fg;
        status.dataset.role = 'status';

        const btnBadge = mkBtn('下載會員徽章', () =>
            downloadMembershipAssets('badge', prefixInput.value, suffixInput.value, capBox.checked, setStatus));
        const btnEmoji = mkBtn('下載自訂表情符號', () =>
            downloadMembershipAssets('emoji', prefixInput.value, suffixInput.value, capBox.checked, setStatus));
        const btnAvatar = mkBtn('下載頭像', () => downloadChannelImage('avatar', setStatus));
        const btnBanner = mkBtn('下載橫幅', () => downloadChannelImage('banner', setStatus));

        const hint = document.createElement('div');
        hint.style.cssText = 'flex-basis:100%;font-size:12px;opacity:.7;color:' + fg + ';';
        hint.textContent = '提示:若下載的表情檔名是 Icon_01(單一會員等級的頻道取不到名稱),請先到該頻道任一支影片的留言框或直播聊天室,點開笑臉表情選單一次,腳本會自動記住名稱,再回來下載。';

        panel.append(btnBadge, btnEmoji, btnAvatar, btnBanner, prefixInput, suffixInput, capLabel, status, hint);
        return panel;
    }

    function ensureChannelPanel() {
        const base = getChannelBasePath();
        const existing = document.getElementById(PANEL_ID);
        if (!cfg.panel) { if (existing && !panelBusy) existing.remove(); return; }

        if (!base) { if (existing) existing.remove(); return; }
        if (existing && existing.isConnected && existing.dataset.path === base) return;
        if (existing) existing.remove();

        const actions = document.querySelector('yt-page-header-view-model yt-flexible-actions-view-model');
        const header = document.querySelector('yt-page-header-view-model, ytd-c4-tabbed-header-renderer, #channel-header-container');
        if (!header) return;

        const panel = buildPanel();
        if (actions && actions.parentElement) actions.insertAdjacentElement('afterend', panel);
        else header.appendChild(panel);
    }

    if (window.top === window.self) {
        setInterval(ensureChannelPanel, 1000);
        window.addEventListener('yt-navigate-finish', ensureChannelPanel);
    }

})();
