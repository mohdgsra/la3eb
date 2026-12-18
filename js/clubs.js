// Popular clubs shown first in the club picker.
// Each id is the club's Wikidata item, checked against Wikidata on 2026-12-18.
// Logos are NOT stored here: they are looked up live (English Wikipedia infobox crest)
// and cached in the database.
export const PRESET_CLUBS = [
  // Spain
  { id: 'Q8682', ar: 'ريال مدريد', en: 'Real Madrid', country: 'إسبانيا', league: 'الدوري الإسباني' , crest: 'en/5/56/Real_Madrid_CF.svg' },
  { id: 'Q7156', ar: 'برشلونة', en: 'FC Barcelona', country: 'إسبانيا', league: 'الدوري الإسباني' , crest: 'en/4/47/FC_Barcelona_(crest).svg' },
  { id: 'Q8701', ar: 'أتلتيكو مدريد', en: 'Atlético Madrid', country: 'إسبانيا', league: 'الدوري الإسباني' , crest: 'en/f/f9/Atletico_Madrid_Logo_2024.svg' },
  { id: 'Q10329', ar: 'إشبيلية', en: 'Sevilla', country: 'إسبانيا', league: 'الدوري الإسباني' , crest: 'en/3/3b/Sevilla_FC_logo.svg' },
  { id: 'Q10333', ar: 'فالنسيا', en: 'Valencia', country: 'إسبانيا', league: 'الدوري الإسباني' , crest: 'en/c/ce/Valenciacf.svg' },
  { id: 'Q12297', ar: 'فياريال', en: 'Villarreal', country: 'إسبانيا', league: 'الدوري الإسباني' , crest: 'en/b/b9/Villarreal_CF_logo-en.svg' },
  { id: 'Q8687', ar: 'أتلتيك بلباو', en: 'Athletic Club', country: 'إسبانيا', league: 'الدوري الإسباني' , crest: 'en/9/98/Club_Athletic_Bilbao_logo.svg' },
  { id: 'Q8723', ar: 'ريال بيتيس', en: 'Real Betis', country: 'إسبانيا', league: 'الدوري الإسباني' , crest: 'en/2/2f/Real_Betis_2022_logo.svg' },
  { id: 'Q10315', ar: 'ريال سوسيداد', en: 'Real Sociedad', country: 'إسبانيا', league: 'الدوري الإسباني' , crest: 'en/f/f1/Real_Sociedad_logo.svg' },
  // England
  { id: 'Q18656', ar: 'مان يونايتد', en: 'Manchester United', country: 'إنجلترا', league: 'الدوري الإنجليزي' , crest: 'en/7/7a/Manchester_United_FC_crest.svg' },
  { id: 'Q50602', ar: 'مان سيتي', en: 'Manchester City', country: 'إنجلترا', league: 'الدوري الإنجليزي' , crest: 'en/e/eb/Manchester_City_FC_badge.svg' },
  { id: 'Q1130849', ar: 'ليفربول', en: 'Liverpool', country: 'إنجلترا', league: 'الدوري الإنجليزي' , crest: 'en/0/0c/Liverpool_FC.svg' },
  { id: 'Q9616', ar: 'تشيلسي', en: 'Chelsea', country: 'إنجلترا', league: 'الدوري الإنجليزي' , crest: 'en/c/cc/Chelsea_FC.svg' },
  { id: 'Q9617', ar: 'أرسنال', en: 'Arsenal', country: 'إنجلترا', league: 'الدوري الإنجليزي' , crest: 'en/5/53/Arsenal_FC.svg' },
  { id: 'Q18741', ar: 'توتنهام', en: 'Tottenham Hotspur', country: 'إنجلترا', league: 'الدوري الإنجليزي' , crest: 'en/b/b4/Tottenham_Hotspur.svg' },
  { id: 'Q18716', ar: 'نيوكاسل', en: 'Newcastle United', country: 'إنجلترا', league: 'الدوري الإنجليزي' , crest: 'en/8/87/Newcastle_United_FC_2026_crest.svg' },
  { id: 'Q18711', ar: 'أستون فيلا', en: 'Aston Villa', country: 'إنجلترا', league: 'الدوري الإنجليزي' , crest: 'en/9/9a/Aston_Villa_FC_new_crest.svg' },
  { id: 'Q5794', ar: 'إيفرتون', en: 'Everton', country: 'إنجلترا', league: 'الدوري الإنجليزي' , crest: 'en/7/7c/Everton_FC_logo.svg' },
  { id: 'Q18747', ar: 'وست هام', en: 'West Ham United', country: 'إنجلترا', league: 'الدوري الإنجليزي' , crest: 'en/c/c2/West_Ham_United_FC_logo.svg' },
  { id: 'Q19467', ar: 'كريستال بالاس', en: 'Crystal Palace', country: 'إنجلترا', league: 'الدوري الإنجليزي' , crest: 'en/a/a2/Crystal_Palace_FC_logo_(2022).svg' },
  { id: 'Q19481', ar: 'ليستر سيتي', en: 'Leicester City', country: 'إنجلترا', league: 'الدوري الإنجليزي' , crest: 'en/2/2d/Leicester_City_crest.svg' },
  // Italy
  { id: 'Q1422', ar: 'يوفنتوس', en: 'Juventus', country: 'إيطاليا', league: 'الدوري الإيطالي' , crest: 'commons/e/ed/Juventus_FC_-_logo_black_(Italy,_2020).svg' },
  { id: 'Q1543', ar: 'ميلان', en: 'AC Milan', country: 'إيطاليا', league: 'الدوري الإيطالي' , crest: 'commons/d/d0/Logo_of_AC_Milan.svg' },
  { id: 'Q631', ar: 'إنتر', en: 'Inter Milan', country: 'إيطاليا', league: 'الدوري الإيطالي' , crest: 'commons/0/05/FC_Internazionale_Milano_2021.svg' },
  { id: 'Q2739', ar: 'روما', en: 'AS Roma', country: 'إيطاليا', league: 'الدوري الإيطالي' , crest: 'en/f/f7/AS_Roma_logo_(2017).svg' },
  { id: 'Q2641', ar: 'نابولي', en: 'Napoli', country: 'إيطاليا', league: 'الدوري الإيطالي' , crest: 'commons/4/4d/SSC_Napoli_2025_(white_and_azure).svg' },
  { id: 'Q2609', ar: 'لاتسيو', en: 'Lazio', country: 'إيطاليا', league: 'الدوري الإيطالي' , crest: 'en/c/ce/S.S._Lazio_badge.svg' },
  { id: 'Q1886', ar: 'أتالانتا', en: 'Atalanta', country: 'إيطاليا', league: 'الدوري الإيطالي' , crest: 'en/f/f2/Atalanta_BC_new_logo.svg' },
  { id: 'Q2052', ar: 'فيورنتينا', en: 'Fiorentina', country: 'إيطاليا', league: 'الدوري الإيطالي' , crest: 'commons/8/8c/ACF_Fiorentina_-_logo_(Italy,_2022).svg' },
  // Germany
  { id: 'Q15789', ar: 'بايرن', en: 'Bayern Munich', country: 'ألمانيا', league: 'الدوري الألماني' , crest: 'commons/8/8d/FC_Bayern_München_logo_(2024).svg' },
  { id: 'Q41420', ar: 'دورتموند', en: 'Borussia Dortmund', country: 'ألمانيا', league: 'الدوري الألماني' , crest: 'commons/6/67/Borussia_Dortmund_logo.svg' },
  { id: 'Q104761', ar: 'ليفركوزن', en: 'Bayer Leverkusen', country: 'ألمانيا', league: 'الدوري الألماني' , crest: 'en/5/59/Bayer_04_Leverkusen_logo.svg' },
  { id: 'Q702455', ar: 'لايبزيغ', en: 'RB Leipzig', country: 'ألمانيا', league: 'الدوري الألماني' , crest: 'en/0/04/RB_Leipzig_2014_logo.svg' },
  { id: 'Q32494', ar: 'شالكه', en: 'Schalke 04', country: 'ألمانيا', league: 'الدوري الألماني' , crest: 'commons/6/6d/FC_Schalke_04_Logo.svg' },
  { id: 'Q101859', ar: 'فولفسبورغ', en: 'VfL Wolfsburg', country: 'ألمانيا', league: 'الدوري الألماني' , crest: 'commons/c/c5/VfL_Wolfsburg_logo_2026.svg' },
  // France
  { id: 'Q483020', ar: 'باريس', en: 'Paris Saint-Germain', country: 'فرنسا', league: 'الدوري الفرنسي' , crest: 'en/a/a7/Paris_Saint-Germain_F.C..svg' },
  { id: 'Q132885', ar: 'مارسيليا', en: 'Marseille', country: 'فرنسا', league: 'الدوري الفرنسي' , crest: 'commons/4/4f/Olympique_de_Marseille_2026_logo.svg' },
  { id: 'Q704', ar: 'ليون', en: 'Lyon', country: 'فرنسا', league: 'الدوري الفرنسي' , crest: 'en/1/1c/Olympique_Lyonnais_logo.svg' },
  { id: 'Q180305', ar: 'موناكو', en: 'Monaco', country: 'موناكو', league: 'الدوري الفرنسي' , crest: 'en/c/cf/LogoASMonacoFC2021.svg' },
  { id: 'Q19516', ar: 'ليل', en: 'Lille', country: 'فرنسا', league: 'الدوري الفرنسي' , crest: 'en/3/3f/Lille_OSC_2018_logo.svg' },
  { id: 'Q191843', ar: 'لانس', en: 'Lens', country: 'فرنسا', league: 'الدوري الفرنسي' , crest: 'en/c/cc/RC_Lens_logo.svg' },
  // Saudi Arabia
  { id: 'Q73965', ar: 'الهلال', en: 'Al Hilal', country: 'السعودية', league: 'دوري روشن السعودي' , crest: 'commons/5/55/Al_Hilal_SFC_Logo.svg' },
  { id: 'Q482764', ar: 'النصر', en: 'Al Nassr', country: 'السعودية', league: 'دوري روشن السعودي' , crest: 'commons/3/3f/Nassr_FC_Logo.svg' },
  { id: 'Q309480', ar: 'الاتحاد', en: 'Al Ittihad', country: 'السعودية', league: 'دوري روشن السعودي' , crest: 'en/8/87/Al-Ittihad_Club_(Jeddah)_logo.svg' },
  { id: 'Q44441', ar: 'الأهلي السعودي', en: 'Al Ahli', country: 'السعودية', league: 'دوري روشن السعودي' , crest: 'en/4/45/Al_Ahli_Saudi_FC_logo.svg' },
  // Others
  { id: 'Q81888', ar: 'أياكس', en: 'Ajax', country: 'هولندا', league: 'الدوري الهولندي' , crest: 'commons/0/0d/Logo_AFC_Ajax_(1928-1991,_2025-).png' },
  { id: 'Q11938', ar: 'آيندهوفن', en: 'PSV Eindhoven', country: 'هولندا', league: 'الدوري الهولندي' , crest: 'en/0/05/PSV_Eindhoven.svg' },
  { id: 'Q134241', ar: 'فاينورد', en: 'Feyenoord', country: 'هولندا', league: 'الدوري الهولندي' , crest: 'commons/f/f9/Feyenoord_logo_since_2024.svg' },
  { id: 'Q131499', ar: 'بنفيكا', en: 'Benfica', country: 'البرتغال', league: 'الدوري البرتغالي' , crest: 'en/a/a2/SL_Benfica_logo.svg' },
  { id: 'Q128446', ar: 'بورتو', en: 'Porto', country: 'البرتغال', league: 'الدوري البرتغالي' , crest: 'en/f/f1/FC_Porto.svg' },
  { id: 'Q75729', ar: 'سبورتينغ لشبونة', en: 'Sporting CP', country: 'البرتغال', league: 'الدوري البرتغالي' , crest: 'en/9/97/Sporting_Clube_de_Portugal_logo_(2026).svg' },
  { id: 'Q19593', ar: 'سلتيك', en: 'Celtic', country: 'اسكتلندا', league: 'الدوري الاسكتلندي' , crest: 'en/7/71/Celtic_FC_crest.svg' },
  { id: 'Q495299', ar: 'غلطة سراي', en: 'Galatasaray', country: 'تركيا', league: 'الدوري التركي' , crest: 'commons/0/07/Galatasaray_S.K._Logo_2026_5-stars.svg' },
  { id: 'Q189671', ar: 'بازل', en: 'FC Basel', country: 'سويسرا', league: 'الدوري السويسري' , crest: 'commons/c/c1/FC_Basel_crest.svg' },
  { id: 'Q16844931', ar: 'إنتر ميامي', en: 'Inter Miami', country: 'الولايات المتحدة', league: 'الدوري الأمريكي' , crest: 'en/5/5c/Inter_Miami_CF_logo.svg' },
  { id: 'Q204357', ar: 'لوس أنجلوس غالاكسي', en: 'LA Galaxy', country: 'الولايات المتحدة', league: 'الدوري الأمريكي' , crest: 'commons/a/ae/LA_Galaxy_logo_(2026).svg' },
  { id: 'Q80955', ar: 'سانتوس', en: 'Santos', country: 'البرازيل', league: 'الدوري البرازيلي' , crest: 'commons/0/0e/Santos_Futebol_Clube_logo_(with_stars_and_crown).png' },
  { id: 'Q17479', ar: 'فلامنغو', en: 'Flamengo', country: 'البرازيل', league: 'الدوري البرازيلي' , crest: 'commons/9/96/Clube_de_Regatas_do_Flamengo_logo.svg' },
  { id: 'Q170703', ar: 'بوكا جونيورز', en: 'Boca Juniors', country: 'الأرجنتين', league: 'الدوري الأرجنتيني' , crest: 'commons/e/e3/Boca_Juniors_logo18.svg' },
  { id: 'Q15799', ar: 'ريفر بليت', en: 'River Plate', country: 'الأرجنتين', league: 'الدوري الأرجنتيني' , crest: 'commons/4/43/Club_Atlético_River_Plate_logo.svg' },
  { id: 'Q223566', ar: 'الأهلي المصري', en: 'Al Ahly', country: 'مصر', league: 'الدوري المصري' , crest: 'en/7/70/Al_Ahly_SC_logo.svg' },
  { id: 'Q286504', ar: 'الزمالك', en: 'Zamalek', country: 'مصر', league: 'الدوري المصري' , crest: 'en/e/ef/Zamalek_SC_logo.svg' },
];

// Crest file on Wikipedia/Wikimedia Commons, checked 2026-12-18 (infobox crest of each club's article).
export function crestUrl(path, px = 250) {
  if (!path) return '';
  const [wiki, a, b, ...rest] = path.split('/'); const file = rest.join('/');
  const thumb = file.endsWith('.png') ? file : file + '.png';
  return `https://upload.wikimedia.org/wikipedia/${wiki}/thumb/${a}/${b}/${encodeURIComponent(file)}/${px}px-${encodeURIComponent(thumb)}`;
}
export const crestPage = path => path ? `https://${path.startsWith('en/') ? 'en.wikipedia.org' : 'commons.wikimedia.org'}/wiki/File:${encodeURIComponent(path.split('/').slice(3).join('/'))}` : '';

export const LEAGUE_ORDER = [...new Set(PRESET_CLUBS.map(c => c.league))];
