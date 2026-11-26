/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Verified Islamic Ecosystem Reference Data
 * Strictly authentic adhkar, well-known Quranic & Prophetic duas, and foundational Tajwid rules.
 */

export interface DhikrPreset {
  id: string;
  arabic: string;
  transliteration: string;
  uzbek: string;
  defaultTarget: number;
}

export const DHIKR_PRESETS: DhikrPreset[] = [
  {
    id: 'subhanallah',
    arabic: 'سُبْحَانَ اللَّهِ',
    transliteration: 'Subhanalloh',
    uzbek: 'Alloh barcha nuqsonlardan pokdir',
    defaultTarget: 33,
  },
  {
    id: 'alhamdulillah',
    arabic: 'الْحَمْدُ لِلَّهِ',
    transliteration: 'Alhamdulillah',
    uzbek: 'Barcha hamd va maqtov Allohga xosdir',
    defaultTarget: 33,
  },
  {
    id: 'allahu_akbar',
    arabic: 'اللَّهُ أَكْبَرُ',
    transliteration: 'Allohu Akbar',
    uzbek: 'Alloh eng buyukdir',
    defaultTarget: 33,
  },
  {
    id: 'istighfar',
    arabic: 'أَسْتَغْفِرُ اللَّهَ الْعَظِيمَ',
    transliteration: "Astag'firullohal Aziym",
    uzbek: "Ulug' Allohdan mag'firat so'rayman",
    defaultTarget: 100,
  },
  {
    id: 'salawat',
    arabic: 'اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ',
    transliteration: 'Allohumma solli ala Muhammadin va ala oli Muhammad',
    uzbek: 'Ey Alloh, Muhammadga va u zotning oilasiga salovot yubor',
    defaultTarget: 100,
  },
];

export interface AuthenticDua {
  id: string;
  category: 'Qur\'oniy duo' | 'Tonggi va kechki' | 'Ilm va hidoyat';
  title: string;
  arabic: string;
  transliteration: string;
  translation: string;
  source: string;
}

export const AUTHENTIC_DUAS: AuthenticDua[] = [
  {
    id: 'rabbana_atina',
    category: "Qur'oniy duo",
    title: 'Ikki dunyo saodati duosi',
    arabic: 'رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ',
    transliteration: "Robbana atina fid-dunya hasanatan va fil-oxirati hasanatan va qina azaban-nar",
    translation: "Ey Robbimiz, bizga bu dunyoda ham yaxshilik ber, oxiratda ham yaxshilik ber va bizni do'zax azobidan saqla.",
    source: 'Baqara surasi, 201-oyat',
  },
  {
    id: 'rabbi_zidni',
    category: 'Ilm va hidoyat',
    title: 'Ilm ziyodaligi duosi',
    arabic: 'رَبِّ زِدْنِي عِلْمًا',
    transliteration: 'Robbi zidniy ilma',
    translation: 'Ey Robbim, ilmimni ziyoda qilgin.',
    source: 'Toha surasi, 114-oyat',
  },
  {
    id: 'rabbana_la_tuzigh',
    category: 'Ilm va hidoyat',
    title: 'Qalb sobitligi duosi',
    arabic: 'رَبَّنَا لَا تُزِغْ قُلُوبَنَا بَعْدَ إِذْ هَدَيْتَنَا وَهَبْ لَنَا مِن لَّدُنكَ رَحْمَةً',
    transliteration: 'Robbana la tuzig\' qulubana ba\'da iz hadaytana va hab lana min ladunka rohmah',
    translation: "Ey Robbimiz, bizni hidoyatga boshlaganingdan keyin qalblarimizni og'dirma va bizga O'z huzuringdan rahmat ato et.",
    source: 'Oli Imron surasi, 8-oyat',
  },
  {
    id: 'allahumma_ainni',
    category: 'Tonggi va kechki',
    title: 'Zikr, shukr va go\'zal ibodat duosi',
    arabic: 'اللَّهُمَّ أَعِنِّي عَلَى ذِكْرِكَ وَشُكْرِكَ وَحُسْنِ عِبَادَتِكَ',
    transliteration: "Allohumma a'inniy ala zikrika va shukrika va husni ibadatik",
    translation: "Ey Allohim, Seni zikr qilishimda, Senga shukr aytishimda va Senga go'zal ibodat qilishimda menga madad bergin.",
    source: 'Sunani Abu Dovud, 1522',
  },
];

export interface AuthenticHadith {
  id: string;
  topic: string;
  arabic: string;
  translation: string;
  source: string;
}

export const AUTHENTIC_HADITHS: AuthenticHadith[] = [
  {
    id: 'khayrukum',
    topic: "Qur'on fazilati",
    arabic: 'خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ',
    translation: "Sizlarning eng yaxshingiz Qur'onni o'rgangan va uni boshqalarga o'rgatgan kishidir.",
    source: 'Sahih al-Buxoriy, 5027',
  },
  {
    id: 'mahir_bil_quran',
    topic: "Qur'on tilovati",
    arabic: 'الْمَاهِرُ بِالْقُرْآنِ مَعَ السَّفَرَةِ الْكِرَامِ الْبَرَرَةِ',
    translation: "Qur'onni mohirlik bilan o'qiydigan kishi mukarram va itoatkor farishtalar bilan birgadir.",
    source: 'Sahih Muslim, 798',
  },
  {
    id: 'innamal_amal',
    topic: 'Niyat va ixlos',
    arabic: 'إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ، وَإِنَّمَا لِكُلِّ امْرِئٍ مَا نَوَى',
    translation: 'Albatta, amallar niyatlarga bog\'liqdir va har bir kishiga niyat qilgan narsasi nasib etadi.',
    source: 'Sahih al-Buxoriy, 1',
  },
];

export interface TajwidRule {
  id: string;
  title: string;
  arabicTitle: string;
  letters: string;
  summary: string;
  exampleArabic: string;
  exampleNote: string;
}

export const TAJWID_RULES: TajwidRule[] = [
  {
    id: 'izhar',
    title: 'Izhori Halqiy',
    arabicTitle: 'الإظهار الحلقي',
    letters: 'ء هـ ع ح غ خ',
    summary: "Sokin nun (نْ) yoki tanvindan keyin olti halq harfidan biri kelsa, nun tovushi g'unnasiz, aniq va ravshan talaffuz qilinadi.",
    exampleArabic: 'مِنْ خَوْفٍ',
    exampleNote: "Sokin nun (نْ) dan keyin «خ» kelgani uchun aniq o'qiladi.",
  },
  {
    id: 'idgham',
    title: "Idg'om (Qo'shib o'qish)",
    arabicTitle: 'الإدغام',
    letters: 'ي ر م ل و ن (يرملون)',
    summary: "Sokin nun yoki tanvindan keyin «يَرْمَلُونَ» harflaridan biri kelsa, nun keyingi harfga qo'shib o'qiladi. «ي ن م و» da g'unna bilan, «ل ر» da g'unnasiz.",
    exampleArabic: 'مَن يَعْمَلْ',
    exampleNote: "Nun «ي» ga g'unna bilan qo'shilib o'qiladi.",
  },
  {
    id: 'iqlab',
    title: 'Iqlob (Aylantirish)',
    arabicTitle: 'الإقلاب',
    letters: 'ب',
    summary: "Sokin nun yoki tanvindan keyin «ب» harfi kelsa, nun tovushi lablar yengil tegishli «م» tovushiga aylantirilib, g'unna bilan o'qiladi.",
    exampleArabic: 'مِن بَعْدِ',
    exampleNote: "Sokin nun «ب» oldida yengil «م» g'unnasi bilan talaffuz qilinadi.",
  },
  {
    id: 'ikhfa',
    title: 'Ixfoi Haqiqiy',
    arabicTitle: 'الإخفاء الحقيقي',
    letters: 'ت ث ج د ذ ز س ش ص ض ط ظ ف ق ك',
    summary: "Sokin nun yoki tanvindan keyin qolgan 15 ta harfdan biri kelsa, nun izhor va idg'om oralig'ida ikki harakat g'unna bilan yashirin o'qiladi.",
    exampleArabic: 'مِن قَبْلُ',
    exampleNote: "Nun tovushi «ق» maxrajiga tayyorlangan holda g'unna bilan o'qiladi.",
  },
  {
    id: 'qalqala',
    title: 'Qalqala',
    arabicTitle: 'القلقلة',
    letters: 'ق ط ب ج د (قطب جد)',
    summary: "Ushbu besh harf sokin holatda kelganda maxrajidan yengil tebranish (aks-sado) bilan chiqariladi.",
    exampleArabic: 'قُلْ هُوَ ٱللَّهُ أَحَدٌ',
    exampleNote: "Vaqf holatida «أَحَدْ» so'zidagi «د» qalqala bilan to'xtatiladi.",
  },
];
