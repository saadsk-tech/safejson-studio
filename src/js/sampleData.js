/**
 * SafeJSON Studio — Embedded Sample Dataset
 * Enables instant offline / file:// demo without requiring an HTTP server.
 */
(function (global) {
  'use strict';
  global.SafeJSON = global.SafeJSON || {};
  global.SafeJSON.SAMPLE_FILE_NAME = 'quran_tafseer_sample.json';
  global.SafeJSON.SAMPLE_DEFAULT_LOCKS = ['id', 'surah_no', 'ayah_no', 'arabic_text'];
  global.SafeJSON.SAMPLE_DATASET = {
  "meta": {
    "source": "Tafseer Dawat-ul-Quran (Sample)",
    "surah_number": 1,
    "surah_name_ar": "سُورَةُ الْفَاتِحَةِ",
    "surah_name_en": "Al-Fatihah",
    "revelation_type": "Makki",
    "total_ayahs": 7,
    "schema_version": "1.0"
  },
  "ayahs": [
    {
      "id": 1,
      "surah_no": 1,
      "ayah_no": 1,
      "arabic_text": "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ",
      "urdu_translation": "شروع اللہ کے نام سے جو بڑا مہربان نہایت رحم والا ہے۔",
      "english_translation": "In the name of Allah, the Entirely Merciful, the Especially Merciful.",
      "tafseer_note": "ہر نیک کام کی ابتدا اللہ تعالیٰ کے نام اور اس کی رحمت کے استحضار سے کی جاتی ہے۔",
      "verified": true
    },
    {
      "id": 2,
      "surah_no": 1,
      "ayah_no": 2,
      "arabic_text": "الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ",
      "urdu_translation": "سب تعریفیں اللہ ہی کے لیے ہیں جو تمام جہانوں کا پالنے والا ہے۔",
      "english_translation": "All praise is due to Allah, Lord of the worlds.",
      "tafseer_note": "حمد میں تعریف کے ساتھ محبت اور تعظیم کا مفہوم بھی شامل ہے۔ رب کا مطلب مالک، خالق اور پرورش کرنے والا ہے۔",
      "verified": true
    },
    {
      "id": 3,
      "surah_no": 1,
      "ayah_no": 3,
      "arabic_text": "الرَّحْمَٰنِ الرَّحِيمِ",
      "urdu_translation": "بڑا مہربان، نہایت رحم والا۔",
      "english_translation": "The Entirely Merciful, the Especially Merciful.",
      "tafseer_note": "الرحمٰن اس کی وسیع اور عام رحمت کو ظاہر کرتا ہے اور الرحیم اس کی دائمی اور خاص رحمت کو۔",
      "verified": true
    },
    {
      "id": 4,
      "surah_no": 1,
      "ayah_no": 4,
      "arabic_text": "مَالِكِ يَوْمِ الدِّينِ",
      "urdu_translation": "روزِ جزا کا مالک ہے۔",
      "english_translation": "Sovereign of the Day of Recompense.",
      "tafseer_note": "یومِ دین سے مراد قیامت اور بدلے کا دن ہے جب صرف اللہ تعالیٰ کا حکم اور عدل چلے گا۔",
      "verified": true
    },
    {
      "id": 5,
      "surah_no": 1,
      "ayah_no": 5,
      "arabic_text": "إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ",
      "urdu_translation": "ہم تیری ہی عبادت کرتے ہیں اور تجھ ہی سے مدد مانگتے ہیں۔",
      "english_translation": "It is You we worship and You we ask for help.",
      "tafseer_note": "یہ آیت توحیدِ الوہیت اور خالص استعانت کا جامع اعلان ہے کہ عبادت اور ماورائے اسباب مدد صرف اللہ کے لیے خاص ہے۔",
      "verified": true
    },
    {
      "id": 6,
      "surah_no": 1,
      "ayah_no": 6,
      "arabic_text": "اهْدِنَا الصِّرَاطَ الْمُسْتَقِيمَ",
      "urdu_translation": "ہمیں سیدھے راستے کی ہدایت دے۔",
      "english_translation": "Guide us to the straight path.",
      "tafseer_note": "صراطِ مستقیم سے مراد قرآن و سنت پر مبنی دینِ اسلام کا واضح اور سیدھا راستہ ہے۔",
      "verified": true
    },
    {
      "id": 7,
      "surah_no": 1,
      "ayah_no": 7,
      "arabic_text": "صِرَاطَ الَّذِينَ أَنْعَمْتَ عَلَيْهِمْ غَيْرِ الْمَغْضُوبِ عَلَيْهِمْ وَلَا الضَّالِّينَ",
      "urdu_translation": "ان لوگوں کا راستہ جن پر تو نے انعام کیا، نہ کہ ان کا جن پر غضب کیا گیا اور نہ گمراہوں کا۔",
      "english_translation": "The path of those upon whom You have bestowed favor, not of those who have evoked anger or of those who are astray.",
      "tafseer_note": "انعام یافتہ لوگوں سے مراد انبیاء، صدیقین، شہداء اور صالحین ہیں جنہوں نے علم کے ساتھ عمل کو جمع کیا۔",
      "verified": false
    }
  ]
};
})(window);
