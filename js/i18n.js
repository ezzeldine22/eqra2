// Interface language: English (default) and Arabic (right-to-left).
// Strings are keyed by their English text, so t('Copied') returns the Arabic when Arabic is on.
// Static text in index.html is translated automatically at startup; JS wraps its strings in t().
import { prefs } from './store.js';

const AR = {
  // ---- library ----
  'Library': 'المكتبة',
  'read in a better light': 'اقرأ في ضوءٍ أجمل',
  'Book feel': 'إحساس الكتاب',
  'Book feel settings': 'إعدادات إحساس الكتاب',
  'Theme': 'المظهر',
  'Change theme': 'تغيير المظهر',
  'Language': 'اللغة',
  'Install app': 'تثبيت التطبيق',
  'eqra2 is installed. Find it with your other apps.': 'تم تثبيت التطبيق. ستجده مع تطبيقاتك الأخرى.',
  'Zoz on GitHub': 'عزالدين على GitHub',
  'Zoz on LinkedIn': 'عزالدين على LinkedIn',
  'Switch to English': 'التبديل إلى الإنجليزية',
  'Switch to Arabic': 'التبديل إلى العربية',
  'A reader for people who love to read': 'قارئ لمن يحبّون القراءة',
  'Open any PDF and get a desk lamp that follows your eyes, ink that feels like a real pen, and margins you can write in.':
    'افتح أي ملف PDF واحصل على مصباح مكتب يتبع عينيك، وحبر يشبه القلم الحقيقي، وهوامش تكتب فيها.',
  'Drop a PDF to begin': 'أفلت ملف PDF للبدء',
  'Continue reading': 'تابع القراءة',
  'Bookshelf view': 'عرض الرف',
  'Shelf': 'الرف',
  'Grid view': 'عرض الشبكة',
  'Grid': 'شبكة',
  'Everything is saved privately in this browser. Nothing is uploaded.': 'كل شيء يُحفظ بخصوصية في هذا المتصفح. لا يُرفع أي شيء.',
  'Remove from library': 'إزالة من المكتبة',
  'Remove': 'إزالة',
  '{n} document': 'مستند واحد',
  '{n} documents': '{n} مستندات',
  '{pct}% · p. {page} of {total}': '{pct}% · ص {page} من {total}',
  '{pct}% read': 'قُرئ {pct}%',
  'just now': 'الآن',
  '{n} min ago': 'قبل {n} دقيقة',
  '{n} h ago': 'قبل {n} ساعة',
  'yesterday': 'أمس',
  '{n} days ago': 'قبل {n} أيام',
  'Remove "{name}" and its notes from this browser? This can’t be undone.': 'هل تريد إزالة «{name}» وملاحظاته من هذا المتصفح؟ لا يمكن التراجع عن ذلك.',
  'Removed from your library': 'أُزيل من مكتبتك',
  'Your library storage': 'مساحة تخزين مكتبتك',
  'Protected': 'محمية',
  'Not protected': 'غير محمية',
  '{used} used': '{used} مستخدمة',
  '{free} available': '{free} متاحة',
  'Your library is protected': 'مكتبتك محمية',
  'Your library is not protected yet': 'مكتبتك غير محمية بعد',
  'Your browser will keep your books even when the device runs low on space.': 'سيحتفظ المتصفح بكتبك حتى عند امتلاء مساحة الجهاز.',
  'Your browser may clear your books if the device runs low on space, or after a while without a visit.': 'قد يحذف المتصفح كتبك إذا امتلأت مساحة الجهاز، أو بعد فترة دون زيارة.',
  'Protect my library': 'احمِ مكتبتي',
  'On iPhone and iPad, Safari can clear websites after 7 days without a visit. Add eqra2 to your Home Screen (Share, then Add to Home Screen) to keep your books safe.': 'على iPhone وiPad قد يحذف Safari بيانات المواقع بعد 7 أيام دون زيارة. أضِف التطبيق إلى الشاشة الرئيسية (مشاركة ثم إضافة إلى الشاشة الرئيسية) لتبقى كتبك آمنة.',
  'Your books are stored only in this browser, on this device.': 'كتبك محفوظة في هذا المتصفح على هذا الجهاز فقط.',
  'Your browser didn\u2019t allow it yet. Visiting eqra2 more often, or bookmarking or installing it, helps.': 'لم يسمح المتصفح بذلك بعد. تكرار الزيارة أو حفظ الموقع في المفضلة أو تثبيته يساعد.',
  'Not enough storage for this PDF ({size}). Remove some books from your library to make room.': 'لا توجد مساحة كافية لهذا الملف ({size}). احذف بعض الكتب من مكتبتك لتوفير مساحة.',
  'This PDF is large ({size}) and may be slow or close the tab on this device. Open it anyway?': 'هذا الملف كبير ({size}) وقد يكون بطيئًا أو يُغلق الصفحة على هذا الجهاز. هل تريد فتحه على أي حال؟',

  // ---- reader top bar ----
  'Reader': 'القارئ',
  'Back to library': 'العودة إلى المكتبة',
  'Sidebar (B)': 'الشريط الجانبي (B)',
  'Toggle sidebar': 'إظهار الشريط الجانبي أو إخفاؤه',
  'Untitled': 'بلا عنوان',
  'Opening…': 'جارٍ الفتح…',
  'Previous page': 'الصفحة السابقة',
  'Page number': 'رقم الصفحة',
  'Next page': 'الصفحة التالية',
  'Zoom out': 'تصغير',
  'Zoom out (−)': 'تصغير (−)',
  'Fit width (0)': 'ملاءمة العرض (0)',
  'Zoom in': 'تكبير',
  'Zoom in (+)': 'تكبير (+)',
  'Ribbon (M)': 'الشريط (M)',
  'Ribbon bookmark': 'شريط العلامة',
  'Shortcuts (?)': 'الاختصارات (?)',
  'Keyboard shortcuts': 'اختصارات لوحة المفاتيح',
  'Fit to width': 'ملاءمة العرض',
  'Fit to screen': 'ملاءمة الشاشة',
  'Fit to screen (0)': 'ملاءمة الشاشة (0)',
  'Comfortable size': 'حجم مريح',
  'Light theme': 'المظهر الفاتح',
  'Sepia theme': 'المظهر الدافئ',
  'Dark theme': 'المظهر الداكن',

  // ---- sidebar ----
  'Sidebar': 'الشريط الجانبي',
  'Outline': 'الفهرس',
  'Pages': 'الصفحات',
  'Notes': 'الملاحظات',
  'Search': 'بحث',
  'Highlights and notes': 'التظليلات والملاحظات',
  'Export': 'تصدير',
  'Search this document': 'ابحث في هذا المستند',
  'Previous result': 'النتيجة السابقة',
  'Next result': 'النتيجة التالية',
  'Loading outline…': 'جارٍ تحميل الفهرس…',
  'No outline in this PDF': 'لا يوجد فهرس في هذا الملف',
  'Use the Pages tab to jump around, or search for a chapter title.': 'استخدم تبويب الصفحات للتنقل، أو ابحث عن عنوان فصل.',
  'Nothing marked yet': 'لا توجد علامات بعد',
  'Select text while reading to highlight it or add a note. Everything you mark shows up here.':
    'حدّد نصًا أثناء القراءة لتظليله أو إضافة ملاحظة. كل ما تعلّمه يظهر هنا.',
  '{n} highlight': 'تظليل واحد',
  '{n} highlights': '{n} تظليلات',
  '{n} with notes': '{n} بملاحظات',
  'Page {n}': 'صفحة {n}',
  'p. {n}': 'ص {n}',
  '{n} drawing and text': 'رسم ونص واحد',
  '{n} drawings and text': '{n} رسومات ونصوص',
  'Highlighted area': 'منطقة مظلّلة',
  'Find anything': 'ابحث عن أي شيء',
  'Search words or phrases across every page.': 'ابحث عن كلمات أو عبارات في كل الصفحات.',
  'Indexing… {pct}%': 'جارٍ الفهرسة… {pct}%',
  '{cur} of {n} results': 'النتيجة {cur} من {n}',
  'No results. Check the spelling, or this PDF may be a scan without text.': 'لا توجد نتائج. تحقق من الإملاء، أو ربما الملف صورة ممسوحة بلا نص.',
  'Ribbon': 'الشريط',
  'Folded pages': 'الصفحات المطوية',
  'Tabs': 'الألسنة',

  // ---- ribbon + tabs ----
  'Place the ribbon on this page': 'ضع الشريط على هذه الصفحة',
  'Remove the ribbon from this page': 'أزل الشريط من هذه الصفحة',
  'Go to the ribbon · page {n}': 'اذهب إلى الشريط · صفحة {n}',
  'Ribbon removed': 'أُزيل الشريط',
  'Ribbon placed on page {n}': 'وُضع الشريط على صفحة {n}',
  'New index tab': 'لسان فهرسة جديد',
  'Add tab': 'إضافة لسان',
  'Add a tab on this page': 'أضف لسانًا على هذه الصفحة',
  'Add an index tab here': 'أضف لسان فهرسة هنا',
  'Remove tab': 'إزالة اللسان',
  'Tab color': 'لون اللسان',
  'Chapter or topic on page {n}': 'فصل أو موضوع في صفحة {n}',
  'Tab added on page {n}': 'أُضيف لسان على صفحة {n}',
  'Tab removed. Press Ctrl Z to undo.': 'أُزيل اللسان. اضغط Ctrl Z للتراجع.',
  'Fold page corner': 'اطوِ زاوية الصفحة',
  'Unfold page corner': 'افرد زاوية الصفحة',
  'Fold corner (D)': 'اطوِ الزاوية (D)',
  'Unfold corner (D)': 'افرد الزاوية (D)',
  'Folded the corner of page {n}': 'طُويت زاوية صفحة {n}',
  'Unfolded page {n}': 'فُردت صفحة {n}',

  // ---- toolbar + tray ----
  'Tools': 'الأدوات',
  'Read and select (V)': 'القراءة والتحديد (V)',
  'Read': 'قراءة',
  'Pen (P)': 'القلم (P)',
  'Pen': 'القلم',
  'Marker (H)': 'القلم العريض (H)',
  'Marker': 'القلم العريض',
  'Shapes (S)': 'الأشكال (S)',
  'Shapes': 'الأشكال',
  'Text (T)': 'النص (T)',
  'Text': 'النص',
  'Eraser (E)': 'الممحاة (E)',
  'Eraser': 'الممحاة',
  'Undo (Ctrl Z)': 'تراجع (Ctrl Z)',
  'Undo': 'تراجع',
  'Redo (Ctrl Shift Z)': 'إعادة (Ctrl Shift Z)',
  'Redo': 'إعادة',
  'Desk lamp (L)': 'مصباح المكتب (L)',
  'Desk lamp': 'مصباح المكتب',
  'Focus (F)': 'التركيز (F)',
  'Focus tools': 'أدوات التركيز',
  'Search (Ctrl F)': 'بحث (Ctrl F)',
  'Drag across ink to erase': 'اسحب فوق الحبر لمسحه',
  'Clear page': 'مسح الصفحة',
  'Fine': 'رفيع',
  'Medium': 'متوسط',
  'Bold': 'عريض',
  'Size {n}': 'الحجم {n}',
  'Box': 'مستطيل',
  'Circle': 'دائرة',
  'Line': 'خط',
  'Arrow': 'سهم',
  'Handwriting': 'خط يدوي',
  'Serif': 'خط كتابي',
  'Hold still at the end to snap a shape': 'توقّف في نهاية الخط ليتحول إلى شكل',
  'Hold still at the end to snap into': 'توقّف في نهاية الخط ليتحول إلى',
  'Hold ⇧ for straight lines': 'اضغط ⇧ لخطوط مستقيمة',
  'Click the page to write': 'انقر على الصفحة للكتابة',
  'Ink': 'حبر', 'Navy': 'كحلي', 'Burgundy': 'خمري', 'Forest': 'أخضر داكن', 'Gold': 'ذهبي', 'Violet': 'بنفسجي',
  'Yellow': 'أصفر', 'Green': 'أخضر', 'Blue': 'أزرق', 'Pink': 'وردي', 'Orange': 'برتقالي',
  '{name} highlight': 'تظليل {name}',
  'Nothing to clear on this page': 'لا شيء لمسحه في هذه الصفحة',
  'Page cleared. Press Ctrl Z to undo.': 'مُسحت الصفحة. اضغط Ctrl Z للتراجع.',
  'Snapped to a clean shape. Keep moving to adjust.': 'تحوّل إلى شكل منتظم. واصل التحريك للضبط.',
  'Two-page book': 'كتاب بصفحتين',
  'Fountain pen': 'قلم حبر',
  'Ballpoint': 'قلم جاف',
  'Felt-tip': 'قلم لبّاد',
  'Brush': 'فرشاة',
  'Pencil': 'قلم رصاص',
  'Calligraphy': 'قلم خط',
  'Scrolling pages': 'صفحات متتابعة',

  // ---- lamp ----
  'Reading strip': 'شريط القراءة',
  'Light pool': 'دائرة الضوء',
  'Beam': 'الشعاع',
  'Warmth': 'الدفء',
  'Room': 'الغرفة',
  'Move your mouse to aim the lamp. Use the arrow keys to move it line by line.': 'حرّك الفأرة لتوجيه المصباح. استخدم الأسهم لتحريكه سطرًا بسطر.',

  // ---- focus ----
  'Focus': 'التركيز',
  'Zen mode': 'وضع الصفاء',
  'Full screen, the interface hides itself': 'ملء الشاشة، وتختفي الواجهة تلقائيًا',
  'Ambience': 'أصوات هادئة',
  'Focus timer': 'مؤقت التركيز',
  'Focus session': 'جلسة تركيز',
  'Short break. Rest your eyes.': 'استراحة قصيرة. أرِح عينيك.',
  'Start': 'ابدأ',
  'Pause': 'إيقاف مؤقت',
  'Resume': 'استئناف',
  'Reset timer': 'إعادة ضبط المؤقت',
  'Soft rain': 'مطر خفيف',
  'Quiet café': 'مقهى هادئ',
  'Fireplace': 'مدفأة',
  'Ocean waves': 'أمواج البحر',
  '{name} volume': 'مستوى صوت {name}',
  'Focus session done. Take a 5 minute break.': 'انتهت جلسة التركيز. خذ استراحة 5 دقائق.',
  'Break over. Back to reading.': 'انتهت الاستراحة. عُد إلى القراءة.',
  'Zen mode. Move the mouse to the top or bottom edge to see controls. Press Z to exit.': 'وضع الصفاء. حرّك الفأرة إلى الحافة العلوية أو السفلية لإظهار الأدوات. اضغط Z للخروج.',
  'Ambience is paused while the Quran plays': 'الأصوات متوقفة أثناء تلاوة القرآن',
  'Quran paused': 'أُوقفت التلاوة',

  // ---- quran ----
  'Quran recitation': 'تلاوة القرآن الكريم',
  'Reciter': 'القارئ',
  'Surah': 'السورة',
  'Famous reciters': 'قرّاء مشهورون',
  'All reciters': 'جميع القرّاء',
  'Previous surah': 'السورة السابقة',
  'Next surah': 'السورة التالية',
  'Play': 'تشغيل',
  'Quran volume': 'مستوى صوت التلاوة',
  'Plays on its own. Other sounds pause while it plays.': 'تُشغَّل وحدها. تتوقف الأصوات الأخرى أثناء التلاوة.',
  'Loading reciters…': 'جارٍ تحميل القرّاء…',
  'Couldn’t load the reciters. Check your connection and try again.': 'تعذّر تحميل القرّاء. تحقق من اتصالك وحاول مجددًا.',
  'Try again': 'حاول مجددًا',
  'Loading…': 'جارٍ التحميل…',
  'Surah {name}': 'سورة {name}',
  'Couldn’t play this recitation. Check your connection.': 'تعذّر تشغيل التلاوة. تحقق من اتصالك.',
  'Continue to the next surah': 'الانتقال تلقائيًا إلى السورة التالية',
  'Show the player while reading': 'إظهار المشغّل أثناء القراءة',
  'Quran player': 'مشغّل القرآن',
  'Open Quran settings': 'فتح إعدادات التلاوة',
  'Stop and hide': 'إيقاف وإخفاء',

  // ---- selection + notes ----
  'Add note': 'إضافة ملاحظة',
  'Copy': 'نسخ',
  'Copied': 'نُسخ',
  'Copy is blocked in this browser': 'النسخ محظور في هذا المتصفح',
  'Remove highlight': 'إزالة التظليل',
  'Highlight removed. Press Ctrl Z to undo.': 'أُزيل التظليل. اضغط Ctrl Z للتراجع.',
  'Highlight some text first, then export.': 'ظلّل بعض النص أولًا، ثم صدّر.',
  'Notes exported as Markdown': 'صُدّرت الملاحظات بصيغة Markdown',
  'Rotate 90° (R)': 'تدوير 90° (R)',
  'Rotate 90 degrees': 'تدوير 90 درجة',
  'Duplicate (Ctrl D)': 'تكرار (Ctrl D)',
  'Duplicate': 'تكرار',
  'Delete (Del)': 'حذف (Del)',
  'Delete drawing': 'حذف الرسم',
  'Drawing deleted. Press Ctrl Z to undo.': 'حُذف الرسم. اضغط Ctrl Z للتراجع.',
  '{n} selected': '{n} محددة',
  '{n} items deleted. Press Ctrl Z to undo.': 'حُذفت {n} عناصر. اضغط Ctrl Z للتراجع.',
  'Drag to rotate. Hold Shift to snap.': 'اسحب للتدوير. اضغط Shift للتدوير بخطوات.',
  'Tip: switch to the pointer (V) and click a drawing to move, resize, rotate, recolor or delete it.':
    'نصيحة: اختر المؤشر (V) وانقر على أي رسم لتحريكه أو تغيير حجمه أو تدويره أو تلوينه أو حذفه.',
  'Write a thought…': 'اكتب فكرة…',
  'Write here…': 'اكتب هنا…',
  'Done': 'تم',
  'Close': 'إغلاق',

  // ---- book feel ----
  'Turn any of these on or off': 'شغّل أو أوقف أيًّا منها',
  'Reading': 'القراءة',
  'Marking': 'العلامات',
  'Open spreads with page turns. Drag a page corner or use the arrow keys.': 'صفحتان متقابلتان مع قلب الصفحات. اسحب زاوية الصفحة أو استخدم الأسهم.',
  'Page edges': 'حواف الصفحات',
  'Stacks of pages on each side show how far you’ve read.': 'رزم الصفحات على الجانبين تُظهر كم قرأت.',
  'Page-turn sound': 'صوت قلب الصفحة',
  'A soft paper sound when a page turns.': 'صوت ورق هادئ عند قلب الصفحة.',
  'Arabic books open right to left': 'الكتب العربية تُفتح من اليمين',
  'PDFs written in Arabic turn their pages from right to left.': 'ملفات PDF العربية تُقلب صفحاتها من اليمين إلى اليسار.',
  'Dog-ears': 'طيّ الزوايا',
  'Click a page’s top corner to fold it.': 'انقر على الزاوية العلوية للصفحة لطيّها.',
  'A silk ribbon that keeps your place.': 'شريط حريري يحفظ مكانك.',
  'Index tabs': 'ألسنة الفهرسة',
  'Colored tabs on the page edge that jump to sections.': 'ألسنة ملوّنة على حافة الصفحة تنقلك إلى الأقسام.',
  'Bookshelf': 'رف الكتب',
  'Show your library as book spines on a wooden shelf.': 'اعرض مكتبتك ككعوب كتب على رف خشبي.',
  ' Works in two-page book mode.': ' يعمل في وضع الكتاب بصفحتين.',
  'That’s the last page': 'هذه آخر صفحة',
  'That’s the first page': 'هذه أول صفحة',

  // ---- files ----
  'That file isn’t a PDF': 'هذا الملف ليس PDF',
  'Couldn’t open that file.': 'تعذّر فتح هذا الملف.',
  'That document is no longer in your library': 'هذا المستند لم يعد في مكتبتك',
  'This PDF is password protected. Password PDFs aren’t supported yet.': 'هذا الملف محمي بكلمة مرور. الملفات المحمية غير مدعومة بعد.',
  'Couldn’t read this PDF.': 'تعذّرت قراءة هذا الملف.',
  'Drop a PDF file': 'أفلت ملف PDF',
  'Drop to open': 'أفلت للفتح',

  // ---- help ----
  'Read and select': 'القراءة والتحديد',
  'Zoom': 'التكبير',
  'Fit width': 'ملاءمة العرض',
  'Previous and next page': 'الصفحة السابقة والتالية',
  'while marking: straight line': 'أثناء التظليل: خط مستقيم',
  'Turn pages in book mode': 'قلب الصفحات في وضع الكتاب',
  'Fold the page corner': 'طيّ زاوية الصفحة',
  'Drag on empty space: select several drawings': 'اسحب على مساحة فارغة: لتحديد عدة رسومات',
  '+ click: add to the selection': '+ نقرة: للإضافة إلى التحديد',
  'Tip: hold the pen still at the end of a stroke to turn it into a clean line, circle or box.':
    'نصيحة: أبقِ القلم ثابتًا في نهاية الخط ليتحول إلى خط مستقيم أو دائرة أو مستطيل.',
};

// whole-HTML translations for sentences that wrap around links or keys
const AR_HTML = {
  hero: 'اقرأ في <em>ضوءٍ أجمل.</em>',
  dz: 'أو <u>اختر ملفًا</u>. يبقى على جهازك.',
  sig: 'صُنع بـ <i class="ti ti-heart sig-heart" aria-label="حب"></i> بواسطة <span class="sig-name">عزالدين</span>',
  lampHint: 'حرّك الفأرة لتوجيه المصباح. استخدم <span class="kbd">↑</span> <span class="kbd">↓</span> لتحريكه سطرًا بسطر.',
};

export const BRAND_AR = 'ٱقۡرَأۡ';
export const brandName = () => (lang === 'ar' ? BRAND_AR : 'eqra2');

const detect = () => ((navigator.language || '').toLowerCase().startsWith('ar') ? 'ar' : 'en');
let lang = prefs.get('lang', null) || detect();

export const getLang = () => lang;
export const isAr = () => lang === 'ar';

export function t(s, vars) {
  let out = lang === 'ar' && AR[s] !== undefined ? AR[s] : s;
  if (vars) out = out.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  return out;
}
/** pick singular or plural key: tn(3, '{n} highlight', '{n} highlights') */
export function tn(n, one, many) { return t(n === 1 ? one : many, { n }); }

const ATTRS = ['data-tip', 'aria-label', 'placeholder', 'title'];

/** translate the static text of index.html (runs once at startup) */
export function applyStaticLang() {
  const html = document.documentElement;
  html.lang = lang;
  html.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.querySelectorAll('.lang-btn').forEach(b => {
    b.querySelector('.lang-glyph').textContent = lang === 'ar' ? 'EN' : 'ع';
    const tip = lang === 'ar' ? 'Switch to English' : 'Switch to Arabic';
    b.dataset.tip = b.ariaLabel = lang === 'ar' ? AR[tip] : tip;
  });
  const snd = document.getElementById('sounds');
  if (snd) snd.dataset.note = t('Ambience is paused while the Quran plays');
  if (lang !== 'ar') return;
  // Arabic brand: إِ in the mark and ٱقۡرَأۡ as the name
  document.querySelectorAll('.brand-mark').forEach(m => { m.textContent = 'إِ'; });
  document.querySelectorAll('.brand-name').forEach(n => { n.textContent = BRAND_AR; });
  const icon = document.querySelector('link[rel="icon"]');
  if (icon) icon.href = 'data:image/svg+xml,' + encodeURIComponent(
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' rx='16' fill='#161b26'/>" +
    "<text x='32' y='44' text-anchor='middle' font-family='Amiri,Geeza Pro,Noto Naskh Arabic,serif' font-size='38' fill='#f2c36b'>إِ</text></svg>");
  document.querySelectorAll('[data-i18n-html]').forEach(el => {
    const v = AR_HTML[el.dataset.i18nHtml];
    if (v) el.innerHTML = v;
  });
  const skip = el => el.closest('script, style, #pages, .kbd, [data-i18n-html]');
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    const raw = n.nodeValue, key = raw.trim();
    if (!key || AR[key] === undefined || skip(n.parentElement)) continue;
    n.nodeValue = raw.replace(key, AR[key]);
  }
  document.querySelectorAll(ATTRS.map(a => `[${a}]`).join(',')).forEach(el => {
    if (el.closest('#pages')) return;
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (v && AR[v] !== undefined) el.setAttribute(a, AR[v]);
    }
  });
  document.title = `${BRAND_AR} — اقرأ في ضوءٍ أجمل`;
}

export function setLang(l) {
  if (l === lang) return;
  prefs.set('lang', l);
  // reload so every part of the interface is rebuilt in the new language (reading position is saved)
  location.reload();
}
export function toggleLang() { setLang(lang === 'ar' ? 'en' : 'ar'); }
