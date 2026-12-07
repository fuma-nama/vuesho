import { FOOTNOTE_KEYS } from "./locale";

const OWN_UI_KEYS = {
  footnotes: FOOTNOTE_KEYS.heading,
  backReference: FOOTNOTE_KEYS.backReference,
  previousImage: "Previous Image(image zoom)(aria-label)",
  nextImage: "Next Image(image zoom)(aria-label)",
} as const;

export type OwnUiKey = (typeof OWN_UI_KEYS)[keyof typeof OWN_UI_KEYS];

export const ownUiKeys: readonly OwnUiKey[] = Object.values(OWN_UI_KEYS);

type OwnTexts = Record<keyof typeof OWN_UI_KEYS, string>;

const OWN_TEXTS: Record<string, OwnTexts> = {
  af: {
    footnotes: "Voetnote",
    backReference: "Terug na verwysing {reference}",
    previousImage: "Vorige prent",
    nextImage: "Volgende prent",
  },
  am: {
    footnotes: "የግርጌ ማስታወሻዎች",
    backReference: "ወደ ማጣቀሻ {reference} ይመለሱ",
    previousImage: "ቀዳሚ ምስል",
    nextImage: "ቀጣይ ምስል",
  },
  ar: {
    footnotes: "الحواشي",
    backReference: "العودة إلى المرجع {reference}",
    previousImage: "الصورة السابقة",
    nextImage: "الصورة التالية",
  },
  az: {
    footnotes: "Qeydlər",
    backReference: "{reference} istinadına qayıdın",
    previousImage: "Əvvəlki şəkil",
    nextImage: "Növbəti şəkil",
  },
  be: {
    footnotes: "Зноскі",
    backReference: "Вярнуцца да спасылкі {reference}",
    previousImage: "Папярэдняя выява",
    nextImage: "Наступная выява",
  },
  bg: {
    footnotes: "Бележки под линия",
    backReference: "Обратно към препратка {reference}",
    previousImage: "Предишно изображение",
    nextImage: "Следващо изображение",
  },
  bn: {
    footnotes: "পাদটীকা",
    backReference: "উল্লেখ {reference}-এ ফিরে যান",
    previousImage: "আগের ছবি",
    nextImage: "পরের ছবি",
  },
  bs: {
    footnotes: "Fusnote",
    backReference: "Nazad na referencu {reference}",
    previousImage: "Prethodna slika",
    nextImage: "Sljedeća slika",
  },
  ca: {
    footnotes: "Notes al peu",
    backReference: "Torna a la referència {reference}",
    previousImage: "Imatge anterior",
    nextImage: "Imatge següent",
  },
  cs: {
    footnotes: "Poznámky pod čarou",
    backReference: "Zpět na odkaz {reference}",
    previousImage: "Předchozí obrázek",
    nextImage: "Další obrázek",
  },
  cy: {
    footnotes: "Troednodiadau",
    backReference: "Yn ôl i gyfeiriad {reference}",
    previousImage: "Delwedd flaenorol",
    nextImage: "Delwedd nesaf",
  },
  da: {
    footnotes: "Fodnoter",
    backReference: "Tilbage til henvisning {reference}",
    previousImage: "Forrige billede",
    nextImage: "Næste billede",
  },
  de: {
    footnotes: "Fußnoten",
    backReference: "Zurück zum Verweis {reference}",
    previousImage: "Vorheriges Bild",
    nextImage: "Nächstes Bild",
  },
  el: {
    footnotes: "Υποσημειώσεις",
    backReference: "Επιστροφή στην αναφορά {reference}",
    previousImage: "Προηγούμενη εικόνα",
    nextImage: "Επόμενη εικόνα",
  },
  eo: {
    footnotes: "Piednotoj",
    backReference: "Reen al referenco {reference}",
    previousImage: "Antaŭa bildo",
    nextImage: "Sekva bildo",
  },
  es: {
    footnotes: "Notas al pie",
    backReference: "Volver a la referencia {reference}",
    previousImage: "Imagen anterior",
    nextImage: "Imagen siguiente",
  },
  et: {
    footnotes: "Joonealused märkused",
    backReference: "Tagasi viite {reference} juurde",
    previousImage: "Eelmine pilt",
    nextImage: "Järgmine pilt",
  },
  eu: {
    footnotes: "Oin-oharrak",
    backReference: "Itzuli {reference} erreferentziara",
    previousImage: "Aurreko irudia",
    nextImage: "Hurrengo irudia",
  },
  fa: {
    footnotes: "پانویس‌ها",
    backReference: "بازگشت به ارجاع {reference}",
    previousImage: "تصویر قبلی",
    nextImage: "تصویر بعدی",
  },
  fi: {
    footnotes: "Alaviitteet",
    backReference: "Takaisin viittaukseen {reference}",
    previousImage: "Edellinen kuva",
    nextImage: "Seuraava kuva",
  },
  fil: {
    footnotes: "Mga talababa",
    backReference: "Bumalik sa sanggunian {reference}",
    previousImage: "Nakaraang Larawan",
    nextImage: "Susunod na Larawan",
  },
  fr: {
    footnotes: "Notes de bas de page",
    backReference: "Retour à la référence {reference}",
    previousImage: "Image précédente",
    nextImage: "Image suivante",
  },
  ga: {
    footnotes: "Fonótaí",
    backReference: "Ar ais go dtí tagairt {reference}",
    previousImage: "An íomhá roimhe seo",
    nextImage: "An chéad íomhá eile",
  },
  gl: {
    footnotes: "Notas ao pé",
    backReference: "Volver á referencia {reference}",
    previousImage: "Imaxe anterior",
    nextImage: "Imaxe seguinte",
  },
  gu: {
    footnotes: "પાદટીપ",
    backReference: "સંદર્ભ {reference} પર પાછા જાઓ",
    previousImage: "પાછલી છબી",
    nextImage: "આગલી છબી",
  },
  ha: {
    footnotes: "Bayanan ƙasa",
    backReference: "Koma zuwa ishara {reference}",
    previousImage: "Hoton baya",
    nextImage: "Hoto na gaba",
  },
  he: {
    footnotes: "הערות שוליים",
    backReference: "חזרה להפניה {reference}",
    previousImage: "התמונה הקודמת",
    nextImage: "התמונה הבאה",
  },
  hi: {
    footnotes: "फ़ुटनोट",
    backReference: "संदर्भ {reference} पर लौटें",
    previousImage: "पिछला चित्र",
    nextImage: "अगला चित्र",
  },
  hr: {
    footnotes: "Fusnote",
    backReference: "Natrag na referencu {reference}",
    previousImage: "Prethodna slika",
    nextImage: "Sljedeća slika",
  },
  hu: {
    footnotes: "Lábjegyzetek",
    backReference: "Vissza a(z) {reference}. hivatkozáshoz",
    previousImage: "Előző kép",
    nextImage: "Következő kép",
  },
  hy: {
    footnotes: "Ծանոթագրություններ",
    backReference: "Վերադառնալ {reference} հղմանը",
    previousImage: "Նախորդ պատկեր",
    nextImage: "Հաջորդ պատկեր",
  },
  id: {
    footnotes: "Catatan kaki",
    backReference: "Kembali ke rujukan {reference}",
    previousImage: "Gambar Sebelumnya",
    nextImage: "Gambar Berikutnya",
  },
  ig: {
    footnotes: "Ndetu ala ala",
    backReference: "Laghachi na ntụaka {reference}",
    previousImage: "Onyonyo gara aga",
    nextImage: "Onyonyo na-esote",
  },
  is: {
    footnotes: "Neðanmálsgreinar",
    backReference: "Til baka í tilvísun {reference}",
    previousImage: "Fyrri mynd",
    nextImage: "Næsta mynd",
  },
  it: {
    footnotes: "Note a piè di pagina",
    backReference: "Torna al riferimento {reference}",
    previousImage: "Immagine precedente",
    nextImage: "Immagine successiva",
  },
  ja: {
    footnotes: "脚注",
    backReference: "参照 {reference} に戻る",
    previousImage: "前の画像",
    nextImage: "次の画像",
  },
  ka: {
    footnotes: "სქოლიოები",
    backReference: "მითითებაზე {reference} დაბრუნება",
    previousImage: "წინა სურათი",
    nextImage: "შემდეგი სურათი",
  },
  kk: {
    footnotes: "Ескертпелер",
    backReference: "{reference} сілтемесіне оралу",
    previousImage: "Алдыңғы кескін",
    nextImage: "Келесі кескін",
  },
  kn: {
    footnotes: "ಅಡಿಟಿಪ್ಪಣಿಗಳು",
    backReference: "ಉಲ್ಲೇಖ {reference} ಗೆ ಹಿಂತಿರುಗಿ",
    previousImage: "ಹಿಂದಿನ ಚಿತ್ರ",
    nextImage: "ಮುಂದಿನ ಚಿತ್ರ",
  },
  ko: {
    footnotes: "각주",
    backReference: "참조 {reference}(으)로 돌아가기",
    previousImage: "이전 이미지",
    nextImage: "다음 이미지",
  },
  la: {
    footnotes: "Adnotationes",
    backReference: "Ad relationem {reference} redire",
    previousImage: "Imago prior",
    nextImage: "Imago sequens",
  },
  lt: {
    footnotes: "Išnašos",
    backReference: "Grįžti į nuorodą {reference}",
    previousImage: "Ankstesnis paveikslėlis",
    nextImage: "Kitas paveikslėlis",
  },
  lv: {
    footnotes: "Zemsvītras piezīmes",
    backReference: "Atpakaļ uz atsauci {reference}",
    previousImage: "Iepriekšējais attēls",
    nextImage: "Nākamais attēls",
  },
  mk: {
    footnotes: "Фусноти",
    backReference: "Назад на референцата {reference}",
    previousImage: "Претходна слика",
    nextImage: "Следна слика",
  },
  ml: {
    footnotes: "അടിക്കുറിപ്പുകൾ",
    backReference: "പരാമർശം {reference}-ലേക്ക് മടങ്ങുക",
    previousImage: "മുമ്പത്തെ ചിത്രം",
    nextImage: "അടുത്ത ചിത്രം",
  },
  mn: {
    footnotes: "Зүүлт тайлбар",
    backReference: "{reference} лавлагаа руу буцах",
    previousImage: "Өмнөх зураг",
    nextImage: "Дараагийн зураг",
  },
  mr: {
    footnotes: "तळटीपा",
    backReference: "संदर्भ {reference} वर परत जा",
    previousImage: "मागील प्रतिमा",
    nextImage: "पुढील प्रतिमा",
  },
  ms: {
    footnotes: "Nota kaki",
    backReference: "Kembali ke rujukan {reference}",
    previousImage: "Imej Sebelumnya",
    nextImage: "Imej Seterusnya",
  },
  my: {
    footnotes: "အောက်ခြေမှတ်ချက်များ",
    backReference: "ကိုးကားချက် {reference} သို့ ပြန်သွားပါ",
    previousImage: "ယခင်ပုံ",
    nextImage: "နောက်ပုံ",
  },
  nb: {
    footnotes: "Fotnoter",
    backReference: "Tilbake til henvisning {reference}",
    previousImage: "Forrige bilde",
    nextImage: "Neste bilde",
  },
  nl: {
    footnotes: "Voetnoten",
    backReference: "Terug naar verwijzing {reference}",
    previousImage: "Vorige afbeelding",
    nextImage: "Volgende afbeelding",
  },
  nn: {
    footnotes: "Fotnotar",
    backReference: "Tilbake til tilvising {reference}",
    previousImage: "Førre bilete",
    nextImage: "Neste bilete",
  },
  pa: {
    footnotes: "ਫੁਟਨੋਟ",
    backReference: "ਹਵਾਲਾ {reference} 'ਤੇ ਵਾਪਸ ਜਾਓ",
    previousImage: "ਪਿਛਲੀ ਤਸਵੀਰ",
    nextImage: "ਅਗਲੀ ਤਸਵੀਰ",
  },
  pl: {
    footnotes: "Przypisy",
    backReference: "Powrót do odwołania {reference}",
    previousImage: "Poprzedni obraz",
    nextImage: "Następny obraz",
  },
  pt: {
    footnotes: "Notas de rodapé",
    backReference: "Voltar à referência {reference}",
    previousImage: "Imagem anterior",
    nextImage: "Próxima imagem",
  },
  ro: {
    footnotes: "Note de subsol",
    backReference: "Înapoi la referința {reference}",
    previousImage: "Imaginea anterioară",
    nextImage: "Imaginea următoare",
  },
  ru: {
    footnotes: "Сноски",
    backReference: "Вернуться к ссылке {reference}",
    previousImage: "Предыдущее изображение",
    nextImage: "Следующее изображение",
  },
  sk: {
    footnotes: "Poznámky pod čiarou",
    backReference: "Späť na odkaz {reference}",
    previousImage: "Predchádzajúci obrázok",
    nextImage: "Ďalší obrázok",
  },
  sl: {
    footnotes: "Opombe",
    backReference: "Nazaj na sklic {reference}",
    previousImage: "Prejšnja slika",
    nextImage: "Naslednja slika",
  },
  so: {
    footnotes: "Qoraallada hoose",
    backReference: "Ku noqo tixraaca {reference}",
    previousImage: "Sawirka hore",
    nextImage: "Sawirka xiga",
  },
  sq: {
    footnotes: "Shënime në fund të faqes",
    backReference: "Kthehuni te referenca {reference}",
    previousImage: "Imazhi i mëparshëm",
    nextImage: "Imazhi pasues",
  },
  sr: {
    footnotes: "Фусноте",
    backReference: "Назад на референцу {reference}",
    previousImage: "Претходна слика",
    nextImage: "Следећа слика",
  },
  "sr-Latn": {
    footnotes: "Fusnote",
    backReference: "Nazad na referencu {reference}",
    previousImage: "Prethodna slika",
    nextImage: "Sledeća slika",
  },
  sv: {
    footnotes: "Fotnoter",
    backReference: "Tillbaka till hänvisning {reference}",
    previousImage: "Föregående bild",
    nextImage: "Nästa bild",
  },
  sw: {
    footnotes: "Tanbihi",
    backReference: "Rudi kwenye rejeleo {reference}",
    previousImage: "Picha iliyotangulia",
    nextImage: "Picha inayofuata",
  },
  ta: {
    footnotes: "அடிக்குறிப்புகள்",
    backReference: "குறிப்பு {reference}-க்குத் திரும்புங்கள்",
    previousImage: "முந்தைய படம்",
    nextImage: "அடுத்த படம்",
  },
  te: {
    footnotes: "ఫుట్‌నోట్‌లు",
    backReference: "సూచన {reference}కి తిరిగి వెళ్లండి",
    previousImage: "మునుపటి చిత్రం",
    nextImage: "తదుపరి చిత్రం",
  },
  th: {
    footnotes: "เชิงอรรถ",
    backReference: "กลับไปที่การอ้างอิง {reference}",
    previousImage: "รูปภาพก่อนหน้า",
    nextImage: "รูปภาพถัดไป",
  },
  tr: {
    footnotes: "Dipnotlar",
    backReference: "{reference} numaralı göndermeye dönün",
    previousImage: "Önceki görsel",
    nextImage: "Sonraki görsel",
  },
  uk: {
    footnotes: "Виноски",
    backReference: "Повернутися до посилання {reference}",
    previousImage: "Попереднє зображення",
    nextImage: "Наступне зображення",
  },
  ur: {
    footnotes: "حواشی",
    backReference: "حوالہ {reference} پر واپس جائیں",
    previousImage: "پچھلی تصویر",
    nextImage: "اگلی تصویر",
  },
  uz: {
    footnotes: "Izohlar",
    backReference: "{reference}-havolaga qaytish",
    previousImage: "Oldingi rasm",
    nextImage: "Keyingi rasm",
  },
  vi: {
    footnotes: "Chú thích",
    backReference: "Quay lại tham chiếu {reference}",
    previousImage: "Hình ảnh trước",
    nextImage: "Hình ảnh tiếp theo",
  },
  yo: {
    footnotes: "Àkíyèsí ìsàlẹ̀",
    backReference: "Padà sí ìtọ́kasí {reference}",
    previousImage: "Àwòrán tó ṣáájú",
    nextImage: "Àwòrán tó kàn",
  },
  zgh: {
    footnotes: "ⵜⵉⵏⴰⴹⵉⵏ",
    backReference: "ⵓⵖⴰⵍ ⵖⵔ ⵓⵙⵎⴻⴽⴽⵉ {reference}",
    previousImage: "ⵜⴰⵡⵍⴰⴼⵜ ⵉⵣⵔⵉⵏ",
    nextImage: "ⵜⴰⵡⵍⴰⴼⵜ ⴷ ⵉⴷⴷⴰⵏ",
  },
  "zh-CN": {
    footnotes: "脚注",
    backReference: "返回引用 {reference}",
    previousImage: "上一张图片",
    nextImage: "下一张图片",
  },
  "zh-TW": {
    footnotes: "註腳",
    backReference: "返回引用 {reference}",
    previousImage: "上一張圖片",
    nextImage: "下一張圖片",
  },
};

export function getOwnUiTexts(tag: string): Record<OwnUiKey, string> | undefined {
  const texts = OWN_TEXTS[tag];
  if (!texts) return;

  const out = {} as Record<OwnUiKey, string>;
  for (const [name, key] of Object.entries(OWN_UI_KEYS)) {
    out[key] = texts[name as keyof OwnTexts];
  }

  return out;
}
