/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Authentic Daily Ayahs & Reflection Library
 * Strictly verified Quranic verses with exact Surah & Ayah attribution.
 */

export interface DailyAyahEntry {
  surahNumber: number;
  ayahNumber: number;
  surahNameUzbek: string;
  arabic: string;
  translationUzbek: string;
  reflectionTitle: string;
  reflectionPrompt: string;
}

export const DAILY_AYAHS: DailyAyahEntry[] = [
  {
    surahNumber: 17,
    ayahNumber: 9,
    surahNameUzbek: 'Isro',
    arabic: 'إِنَّ هَٰذَا ٱلْقُرْءَانَ يَهْدِى لِلَّتِى هِىَ أَقْوَمُ',
    translationUzbek:
      "Albatta, bu Qur'on eng to'g'ri yo'lga hidoyat qilur va ezgu amallarni qiladigan mo'minlarga ulug' mukofot borligi haqida xushxabar berur.",
    reflectionTitle: 'Hidoyat va sobitqadamlik',
    reflectionPrompt:
      "Bugun qaysi qaror yoki muomalangizda Qur'oniy adolat va yumshoqlikni amalda qo'llay olasiz?",
  },
  {
    surahNumber: 13,
    ayahNumber: 28,
    surahNameUzbek: "Ra'd",
    arabic: 'أَلَا بِذِكْرِ ٱللَّهِ تَطْمَئِنُّ ٱلْقُلُوبُ',
    translationUzbek:
      'Ogoh bo‘lingizkim, Allohni zikr qilish bilan qalblar orom topur.',
    reflectionTitle: 'Qalb xotirjamligi',
    reflectionPrompt:
      "Kun davomida shoshilish o'rniga besh daqiqa sokin zikr va shukr uchun vaqt ajrating.",
  },
  {
    surahNumber: 94,
    ayahNumber: 6,
    surahNameUzbek: 'Sharh',
    arabic: 'إِنَّ مَعَ ٱلْعُسْرِ يُسْرًا',
    translationUzbek: 'Albatta, qiyinchilik bilan birga yengillik bordir.',
    reflectionTitle: 'Sabr va umid',
    reflectionPrompt:
      "Alloh yengillikni qiyinchilikdan keyin emas, aynan uning ichida va yonida berishini eslang.",
  },
  {
    surahNumber: 2,
    ayahNumber: 152,
    surahNameUzbek: 'Baqara',
    arabic: 'فَٱذْكُرُونِىٓ أَذْكُرْكُمْ وَٱشْكُرُوا۟ لِى وَلَا تَكْفُرُونِ',
    translationUzbek:
      'Bas, Meni eslangiz, Men ham sizlarni eslayman. Menga shukr qilingiz va noshukrlik qilmangiz.',
    reflectionTitle: 'Zikr va shukronalik',
    reflectionPrompt:
      "Bugun sizga berilgan uchta ne'matni sanab, chin qalbdan hamd ayting.",
  },
  {
    surahNumber: 2,
    ayahNumber: 286,
    surahNameUzbek: 'Baqara',
    arabic: 'لَا يُكَلِّفُ ٱللَّهُ نَفْسًا إِلَّا وُسْعَهَا',
    translationUzbek:
      'Alloh hech bir jonga toqatidan tashqari narsani yuklamas.',
    reflectionTitle: 'Ilohiy rahmat va mas’uliyat',
    reflectionPrompt:
      "Har bir sinov insonning imkoniyati doirasida beriladi; sabr va duo bilan harakat qiling.",
  },
  {
    surahNumber: 73,
    ayahNumber: 4,
    surahNameUzbek: 'Muzzammil',
    arabic: 'وَرَتِّلِ ٱلْقُرْءَانَ تَرْتِيلًا',
    translationUzbek: "Va Qur'onni tartil bilan (dona-dona, tajvid bilan) tilovat qil.",
    reflectionTitle: 'Tartil bilan tilovat',
    reflectionPrompt:
      "Ko'p sahifa shoshilib o'qishdan ko'ra, ozgina oyatni tajvid va tadabbur bilan o'qish barakaliroqdir.",
  },
  {
    surahNumber: 65,
    ayahNumber: 3,
    surahNameUzbek: 'Taloq',
    arabic: 'وَمَن يَتَوَكَّلْ عَلَى ٱللَّهِ فَهُوَ حَسْبُهُۥٓ',
    translationUzbek:
      'Kim Allohga tavakkul qilsa, bas, (Allohning) O‘zi unga kifoyadir.',
    reflectionTitle: 'Tavakkul va xotirjamlik',
    reflectionPrompt:
      "Sabablarni halol ado eting, natijasini esa Allohning hikmatiga topshiring.",
  },
  {
    surahNumber: 39,
    ayahNumber: 53,
    surahNameUzbek: 'Zumar',
    arabic: 'لَا تَقْنَطُوا۟ مِن رَّحْمَةِ ٱللَّهِ ۚ إِنَّ ٱللَّهَ يَغْفِرُ ٱلذُّنُوبَ جَمِيعًا',
    translationUzbek:
      "Allohning rahmatidan noumid bo'lmangiz! Albatta, Alloh barcha gunohlarni mag'firat qilur.",
    reflectionTitle: 'Rahmat va istig‘for',
    reflectionPrompt:
      "Tavba va istig'for qalbni yangilaydi; bugun samimiy istig'for aytishni unutmang.",
  },
];

export function getDailyAyahIndex(date: Date = new Date()): number {
  const startOfYear = new Date(date.getFullYear(), 0, 0);
  const diff = date.getTime() - startOfYear.getTime();
  const dayOfYear = Math.floor(diff / (1000 * 60 * 60 * 24));
  return dayOfYear % DAILY_AYAHS.length;
}
