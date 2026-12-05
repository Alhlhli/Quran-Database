/* =====================================================================
   النواة المشتركة لتطبيق قاعدة بيانات القرآن الكريم (core.js)
   - مصدر واحد للحقيقة للأعمدة والإعدادات والبيانات
   - دوال نقية قابلة للاختبار (Browser + Node CommonJS)
   - أدوات آمنة لبناء DOM ومنع ثغرات XSS
   ===================================================================== */
(function (root, factory) {
    'use strict';
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.QuranCore = factory();
    }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    const PLACEHOLDER = 'ـــ';

    const STORAGE_KEYS = Object.freeze({
        SETTINGS: 'quranSettings',
        FAVORITES: 'quranFavorites',
        STATS_PREFS: 'quranStatsPrefs',
        QUIZ_BEST: 'quranQuizBest',
        QUIZ_HISTORY: 'quranQuizHistory',
        QUIZ_MUTE: 'quranQuizMute',
        TUTORIAL: 'quranTutorialSeen',
        COMPARE_HIDDEN: 'quranCompareHidden',
    });

    const ARABIC_ALPHABET = Object.freeze(Array.from('ابتثجحخدذرزسشصضطظعغفقكلمنهوي'));
    const alphabetForms = Object.freeze({
        'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ء': 'ا', 'ؤ': 'ا', 'ئ': 'ا', 'ى': 'ا', 'ة': 'ت',
    });
    const alphabetLetter = letter => alphabetForms[letter] || letter;

    const NAV_ITEMS = Object.freeze([
        { id: 'index',      href: 'index.html',          icon: 'fa-solid fa-table',           label: 'الجدول' },
        { id: 'mushaf', href: 'mushaf.html', icon: 'fa-solid fa-book-quran', label: 'المصحف الشريف' },
        { id: 'stats',      href: 'stats.html',          icon: 'fa-solid fa-chart-pie',       label: 'الإحصائيات' },
        { id: 'compare',    href: 'compare.html',        icon: 'fa-solid fa-scale-balanced',  label: 'مقارنة السور' },
        { id: 'entities',   href: 'entities.html',       icon: 'fa-solid fa-compass',         label: 'الكشّاف' },
        { id: 'revelation', href: 'revelation.html',     icon: 'fa-solid fa-timeline',        label: 'ترتيب النزول' },
        { id: 'letters',    href: 'letters.html',        icon: 'fa-solid fa-font',            label: 'الحروف والتشكيل' },
        { id: 'quiz',       href: 'quiz.html',           icon: 'fa-solid fa-trophy',          label: 'المسابقة' },
        { id: 'methodology', href: 'methodology.html', icon: 'fa-solid fa-book', label: 'دليل الحقول وطرق العدّ' },
        { id: 'faq',        href: 'faq.html',            icon: 'fa-solid fa-circle-question', label: 'أسئلة ومعلومات' },
        { id: 'tutorial',   href: 'index.html#tutorial', icon: 'fa-solid fa-graduation-cap',  label: 'جولة تعليمية', tutorial: true },
        { id: 'github',     href: 'https://github.com/Alhlhli/Quran-Database', icon: 'fa-brands fa-github', label: 'GitHub', external: true },
    ]);

    /* تعريف الأعمدة — مصدر واحد للحقيقة للجدول والفرز والتصفية والتصدير */
    const COLUMNS = Object.freeze([
        // ① التعريف
        { key: 'name',                label: 'اسم السورة',               icon: 'fa-book-quran',        type: 'text' },
        { key: 'number',              label: 'رقمها',                    icon: 'fa-hashtag',           type: 'num' },
        { key: 'type',                label: 'التصنيف', note: 'المكية ما نزل قبل هجرة النبي ﷺ إلى المدينة، والمدنية ما نزل بعدها.',                  icon: 'fa-kaaba',             type: 'text' },
        { key: 'revelationOrder',     label: 'ترتيب النزول',             icon: 'fa-arrow-down-1-9',    type: 'num' },
        // ② الإحصاء العددي
        { key: 'verses',              label: 'الآيات', note: 'يعرض الحقل عدد الآيات حسب ترقيم مصحف المدينة برواية حفص عن عاصم، ومجموعها ٦٢٣٦ آية وفق العدّ الكوفي. البسملة آية مرقّمة في الفاتحة، وترد ضمن الآية ٣٠ من سورة النمل. وتُكتب في افتتاح بقية السور دون رقم مستقل، وتبدأ سورة التوبة من غير بسملة.',                   icon: 'fa-list-ol',           type: 'num' },
        { key: 'words',               label: 'الكلمات', note: 'عدد الكلمات المرجعي للسورة في قاعدة البيانات، وفق رسم المصحف برواية حفص عن عاصم. لا يبيّن توثيق هذا الحقل قاعدة فصل الكلمات أو كيفية احتساب البسملة الافتتاحية. واستثناء البسملة المذكور في المصدر يخصّ المتوسطات.',                  icon: 'fa-font',              type: 'num' },
        { key: 'letters',             label: 'الحروف', note: 'عدد الحروف المرجعي للسورة في قاعدة البيانات وفق رسم المصحف برواية حفص عن عاصم. لا يفصّل المصدر قواعد عدّ الحرف المشدّد أو علامات الضبط، ولا يحدّد معاملة البسملة الافتتاحية في هذا الحقل. استثناء البسملة الموثّق يخصّ المتوسطات.',                   icon: 'fa-spell-check',       type: 'num' },
        { key: 'sajdahs',             label: 'السجدات', note: 'يعرض الحقل مواضع سجود التلاوة المعلّمة في مصحف المدينة. مجموعها ١٥ موضعًا في ١٤ سورة، منها آيتان في الحج (١٨ و٧٧). وفي بعض المواضع خلاف فقهي، ومنه سجدة الحج الثانية وسجدة ص.',                  icon: 'fa-person-praying',    type: 'num' },
        { key: 'allah',               label: 'ذكر «الله»', note: 'عدد مرات ورود لفظ الجلالة «الله» في السورة بحسب قاعدة البيانات. يذكر توثيق المشروع مراجعة الحقل، ولا يحدّد كيفية احتساب البسملة الافتتاحية أو معالجة الصيغ المتصلة بحروف مثل الواو والباء واللام.',               icon: 'fa-mosque',            type: 'num' },
        // ③ المذكورات
        { key: 'prophets', emptyListLabel: PLACEHOLDER,            label: 'الأنبياء المذكورون', noteTitle: 'معيار الذكر الصريح', note: 'يُفهرس اسم النبي عند وروده صراحةً في الآية، ويضمّ الاسم المذكور في النسب مثل «بني آدم». مرجع كل مدخل الآية المرتبطة به في المصحف. تشير «ـــ» إلى خلوّ القائمة أو غياب بياناتها.',       icon: 'fa-users',             type: 'text', multiValue: true },
        { key: 'allahNames', emptyListLabel: PLACEHOLDER,          label: 'أسماء الله المذكورة', noteTitle: 'معيار إدراج الاسم', note: 'يفهرس الحقل الأسماء والأوصاف والتراكيب المسندة إلى الله في الآيات المرقّمة. يُرجع في تعيين اللفظ إلى سياق الآية. فالحكيم في أول يس وصفٌ للقرآن، وجاء «بقادر» في الآية ٨١. ويشمل الفهرس تعبيرات وصفية مثل «شديد العقاب».',      icon: 'fa-star-and-crescent', type: 'text', multiValue: true },
        { key: 'numbers',             label: 'الأرقام المذكورة', emptyListLabel: PLACEHOLDER, noteTitle: 'معيار إدراج العدد', note: 'تُسجَّل الكمية المحدّدة بلفظ عدد، بما فيها الكسور وألفاظ التوزيع مثل «مثنى»، ويُفصل العدد الترتيبي الدال على مرتبة عن العدد الأصلي. تُجمع صيغ العدد الواحد تحت تسمية واحدة مع حفظ لفظ الآية في الشاهد. يُدرج العدد المركّب بقيمته، وتبقى المقادير المنفصلة بالزيادة أو الاستثناء مستقلة. لا تُستخرج الأعداد من صيغة المثنّى وحدها أو من ألفاظ غير محدّدة مثل «ألوف» و«بضع»، ولا يُحسب «أحد» بمعنى أيّ شخص.',         icon: 'fa-calculator',        type: 'text', multiValue: true, mergeVariants: true },
        { key: 'colors',              label: 'الألوان المذكورة', emptyListLabel: PLACEHOLDER, noteTitle: 'معيار إدراج اللون', note: 'يُرجع في ألفاظ الألوان إلى سياق الآية. يجمع الحقل الصيغ تحت اللون، ويحفظ لفظ الآية في الشاهد. فمن الأخضر «مُدْهَامَّتَانِ» في الرحمن ٦٤، ومن الأسود «أَحْوَى» في الأعلى ٥، وفق تفسير الطبري.',         icon: 'fa-palette',           type: 'text', multiValue: true, mergeVariants: true },
        { key: 'animals',             label: 'الحيوانات المذكورة', emptyListLabel: PLACEHOLDER, noteTitle: 'معيار إدراج الحيوان', note: 'تُفهرس أسماء الحيوان وأسماء الأجناس مثل الطير والأنعام والدابة، وتُجمع صيغ المفرد والجمع تحت مدخل واحد مع حفظ لفظ الآية. يشمل الفهرس التشبيه إذا سُمّي الحيوان فيه، مثل «كأنها جانّ». وتبقى الأسماء المستقلة مثل الناقة والعجل مداخل منفصلة. لم تُنسب «العاديات» إلى الخيل استنتاجاً من الوصف، ولم يُسجَّل الأسد من «قسورة» لاحتمال معنى الرماة أيضاً. تظهر «ـــ» للسورة التي تخلو من الأسماء المدرجة أو تغيب بياناتها.', icon: 'fa-dove', type: 'text', multiValue: true, mergeVariants: true },
        // ④ تحليل الحروف
        { key: 'disconnectedLetters', label: 'حروف مقطعة', noteTitle: 'دلالة الحقل', note: 'يسجّل الحقل فواتح ٢٩ سورة بالحروف المقطعة، مثل «الم» و«حم». تظهر «ـــ» في عرض السور التي تخلو من الحروف المقطعة. وتبقى الخلية الفارغة في التصدير للقيمة الغائبة.',               icon: 'fa-puzzle-piece',      type: 'text' },
        { key: 'mostFrequentLetter',  label: 'أكثر حرف', noteTitle: 'تكرار الحروف والتعادل', note: 'يُحصى كل حرف مكتوب في الآيات المرقّمة وفق رسم المصحف المعروض، مع توحيد ألف الوصل والألف. تبقى صور الهمزة والألف المقصورة والتاء المربوطة ظاهرة بحسب رسمها. لا تُعدّ الحركات وعلامات الضبط والوقف، ويُحسب رسم الحرف المشدّد مرة واحدة. الرقم هو عدد مواضع كل حرف متصدّر، وتُعرض جميع حالات التعادل.', icon: 'fa-a', type: 'text', multiValue: true, freqItems: true },
        { key: 'uniqueLetters',       label: 'الحروف الفريدة', noteTitle: 'تمييز الحروف', note: 'هذا عدد الحروف المختلفة في الآيات المرقّمة من أبجدية عربية من ٢٨ حرفًا. تُجمع الألف المقصورة وصور الهمزة مع الألف، والتاء المربوطة مع التاء في هذا الإحصاء. ولا تُحسب الحركات وعلامات الضبط والوقف.',           icon: 'fa-fingerprint',       type: 'num' },
        { key: 'missingLetters',      label: 'الحروف غير المذكورة', noteTitle: 'دلالة قائمة الحروف', note: 'الحروف الغائبة هي متمّمة الحروف الموجودة من الأبجدية المعتمدة في الدليل. يشير 0 () إلى اكتمال الحروف، ويعرض الدليل شاهدًا لكل حرف موجود في السورة.',      icon: 'fa-ban',               type: 'text' },
        { key: 'mostCommonEndLetter', label: 'أكثر نهاية (حرف)', noteTitle: 'تكرار حروف الخواتيم', note: 'يُحصى آخر حرف مكتوب من آخر كلمة في كل آية مرقّمة، وفق قاعدة الرسم المعروضة في الدليل. الرقم يبيّن عدد الآيات لكل حرف متصدّر. وتظهر جميع الحروف المتعادلة وروابط الآيات.', icon: 'fa-flag-checkered', type: 'text', multiValue: true, freqItems: true },
        { key: 'uniqueEndLetters',    label: 'نهايات الحروف الفريدة', noteTitle: 'تمييز حروف الخواتيم', note: 'يُحصى الحرف الأخير المكتوب من آخر كلمة في كل آية مرقّمة، ثم تُجمع الخواتيم وفق أبجدية الدليل ذات ٢٨ حرفًا. يبيّن الرقم عدد الحروف المختلفة، وتعرض الشواهد كل الآيات التي تنتهي بكل حرف.', icon: 'fa-fingerprint', type: 'text', multiValue: true },
        // ⑤ تحليل الكلمات والجُمل
        { key: 'mostCommonLastWord',  label: 'أكثر كلمة نهاية', noteTitle: 'تكرار كلمات الخواتيم', note: 'يُحصى تكرار آخر كلمة من كل آية مرقّمة في مصحف المدينة، ويعرض الحقل جميع الكلمات المتعادلة في أعلى تكرار. يحفظ العدّ حروف العطف والجر المتصلة بالكلمة، ويتجاوز التشكيل وعلامات الوقف والسجود. الرقم بين القوسين هو عدد الآيات لكل كلمة متصدّرة.',          icon: 'fa-flag',              type: 'text', multiValue: true, freqItems: true },
        { key: 'longestWord',         label: 'أطول كلمة', noteTitle: 'طول الكلمة والتعادل', note: 'تُقاس أطول الكلمات بعدد حروفها بعد توحيد بعض صور الألف في العرض وحذف التشكيل وعلامات الضبط والوقف. تدخل الحروف المتصلة مثل الواو والباء في الطول. تُدرج كل الكلمات المتعادلة، والرقم طول كل واحدة بالحروف.', icon: 'fa-maximize', type: 'text', multiValue: true },
        { key: 'shortestWord',        label: 'أقصر كلمة', noteTitle: 'قِصر الكلمة والتعادل', note: 'تُقاس أقصر الكلمات بعدد حروفها بعد توحيد بعض صور الألف في العرض وحذف التشكيل وعلامات الضبط والوقف. تدخل الحروف المتصلة في الطول. تُدرج كل الكلمات المتعادلة، والرقم طول كل واحدة بالحروف.', icon: 'fa-minimize', type: 'text', multiValue: true },
        { key: 'startPhrase1',        label: 'أكثر جملة بدأت بها الآيات', noteTitle: 'تكرار عبارات البدايات', note: 'تتألف عبارة البداية من أول وحدتين نصيتين في ترميز مصحف المدينة المرفق. تُحسب اللواصق ضمن الكلمة وتُستبعد الآية ذات الكلمة الواحدة من عدّ العبارات. يفصل الرمز | بين جميع العبارات المتعادلة، والرقم يبيّن عدد الآيات لكل عبارة متصدّرة.', icon: 'fa-quote-right', type: 'text', multiValue: true },
        { key: 'endPhrase1',          label: 'أكثر جملة انتهت بها الآيات', noteTitle: 'تكرار عبارات الخواتيم', note: 'تتألف عبارة الخاتمة من آخر وحدتين نصيتين في ترميز مصحف المدينة المرفق. تُحسب اللواصق ضمن الكلمة وتُستبعد الآية ذات الكلمة الواحدة من عدّ العبارات. يفصل الرمز | بين جميع العبارات المتعادلة، والرقم يبيّن عدد الآيات لكل عبارة متصدّرة.', icon: 'fa-quote-left', type: 'text', multiValue: true },
        // ⑥ الآيات
        { key: 'longestVerse',        label: 'أطول آية', noteTitle: 'اختيار أطول آية', note: 'تُقاس أطول آية بأكبر عدد من وحدات الكلمات في نص مصحف المدينة المرفق. تُحسب الآيات المرقّمة، وتدخل الحروف المتصلة ضمن كلمتها. تُستبعد علامات الآيات والوقف والسجود والبسملة الافتتاحية غير المرقّمة. تُدرج جميع الآيات المتعادلة، ويعرض الدليل رقم كل آية وعدد كلماتها.', icon: 'fa-maximize', type: 'text', verse: true, multiValue: true },
        { key: 'shortestVerse',        label: 'أقصر آية', noteTitle: 'اختيار أقصر آية', note: 'تُقاس أقصر آية بأقل عدد من وحدات الكلمات في نص مصحف المدينة المرفق، وفق قاعدة أطول آية نفسها. تدخل الآية المرقّمة ذات الكلمة الواحدة، بما فيها الحروف المقطعة إذا كانت وحدة مستقلة في آية مرقّمة. تُدرج جميع الآيات المتعادلة، ويعرض الدليل أرقامها.', icon: 'fa-minimize', type: 'text', verse: true, multiValue: true },
        { key: 'avgWords',            label: 'متوسط الآية (كلمات)', noteTitle: 'حساب متوسط الكلمات', note: 'متوسط عدد الكلمات في الآية هو عدد الكلمات المحتسبة في السورة مقسوماً على عدد آياتها. تنقل القاعدة هذا المتوسط من إحصاءات مصحف المدينة ١٤٤١هـ، التي تستثني البسملة الافتتاحية في المتوسطات. يُعرض الرقم المسجّل بمنزلتين عشريتين. لا يفصّل المصدر قاعدة التقريب الأصلية، ولا يعيد التطبيق حسابه من عمود الكلمات.',      icon: 'fa-percent',           type: 'num' },
        { key: 'avgLetters',            label: 'متوسط الآية (حروف)', noteTitle: 'حساب متوسط الحروف', note: 'متوسط عدد الحروف في الآية هو عدد الحروف المحتسبة في السورة مقسوماً على عدد آياتها. تنقل القاعدة هذا المتوسط من إحصاءات مصحف المدينة ١٤٤١هـ، التي تستثني البسملة الافتتاحية في المتوسطات. يُعرض الرقم المسجّل بمنزلتين عشريتين. لا يفصّل المصدر قاعدة التقريب الأصلية، ولا يعيد التطبيق حسابه من عمود الحروف.',      icon: 'fa-percent',           type: 'num' },

        // ===== بيانات إضافية — تظهر من قسم "بيانات إضافية" بالإعدادات =====
        { key: 'firstWord',           label: 'أول كلمة', noteTitle: 'اختيار أول كلمة', note: 'تُعرض الكلمة كما سجّلتها القاعدة. ففي الفاتحة «بِسْمِ»، وفي البقرة «الم»، وفي الشورى «حم» بينما يسجّل حقل الحروف المقطعة «حم عسق». لا يذكر التوثيق قاعدة عامة لاستخراج الكلمة أو معاملة البسملة في هذا الحقل؛ واستثناء البسملة الموثّق يخصّ المتوسطات.',                 icon: 'fa-quote-right',       type: 'text', extra: true },
        { key: 'lastWord',            label: 'آخر كلمة', noteTitle: 'اختيار آخر كلمة', note: 'يعرض الحقل الكلمة المسجّلة في ختام السورة بتشكيلها، مثل «الضَّالِّينَ» في الفاتحة و«وَالنَّاسِ» في الناس. لا يحدّد توثيق المشروع خطوات استخراج الكلمة أو فصل الحروف المتصلة بها. ولتكرار الكلمات في خواتيم الآيات حقل مستقل.',                 icon: 'fa-quote-left',        type: 'text', extra: true },
        { key: 'mostFrequentWord',    label: 'أكثر كلمة', noteTitle: 'التكرار والتعادل', note: 'تُحسب كل مرة تظهر فيها الكلمة في الآيات المرقّمة بحسب الوحدات النصية لمصحف المدينة. يضمّ الحقل جميع الكلمات المتعادلة في أعلى تكرار، والعدد بين القوسين هو تكرار كل واحدة. تُحفظ الحروف المتصلة، ويُستبعد التشكيل وعلامات الوقف والسجود.',                icon: 'fa-chart-simple',      type: 'text', extra: true, multiValue: true, freqItems: true },
        // إحصاءات مصحف ١٤٤١
        { key: 'juzCount',            label: 'عدد الأجزاء', noteTitle: 'مقدار السورة بالأجزاء', note: 'القيمة من إحصاءات مصحف المدينة ١٤٤١هـ، وتعبّر عن مقدار السورة بوحدة الجزء، وقد تكون كسراً مثل 2.382 للبقرة. لا يحدّد المصدر معادلة حساب الكسر أو رقمَي جزء البداية والنهاية، فلا يمكن استنتاج عدد الأجزاء التي تمرّ بها السورة من هذه القيمة وحدها.',              icon: 'fa-layer-group',       type: 'num',  extra: true },
        { key: 'hizbCount',           label: 'عدد الأحزاب',              icon: 'fa-layer-group',       type: 'num',  extra: true },
        { key: 'pageCount',           label: 'عدد الصفحات',              icon: 'fa-file-lines',        type: 'num',  extra: true },
        { key: 'lineCount',           label: 'عدد الأسطر',               icon: 'fa-align-justify',     type: 'num',  extra: true },
        { key: 'dotCount',            label: 'عدد النقاط',               icon: 'fa-braille',           type: 'num',  extra: true },
        { key: 'stopMarks',           label: 'علامات الوقف',             icon: 'fa-circle-stop',       type: 'num',  extra: true },
        { key: 'fatha',               label: 'الفتحات',                  icon: 'fa-quran',             type: 'num',  extra: true },
        { key: 'damma',               label: 'الضمات',                   icon: 'fa-quran',             type: 'num',  extra: true },
        { key: 'kasra',               label: 'الكسرات',                  icon: 'fa-quran',             type: 'num',  extra: true },
        { key: 'sukoon',              label: 'السكون',                   icon: 'fa-quran',             type: 'num',  extra: true },
        { key: 'shadda',              label: 'الشدّات',                  icon: 'fa-quran',             type: 'num',  extra: true },
        { key: 'tanwinFath',          label: 'تنوين الفتح',              icon: 'fa-quran',             type: 'num',  extra: true },
        { key: 'tanwinDamm',          label: 'تنوين الضم',               icon: 'fa-quran',             type: 'num',  extra: true },
        { key: 'tanwinKasr',          label: 'تنوين الكسر',              icon: 'fa-quran',             type: 'num',  extra: true },
        { key: 'madd',                label: 'المدود',                   icon: 'fa-wave-square',       type: 'num',  extra: true },
        { key: 'daggerAlif',          label: 'الألف الخنجرية',           icon: 'fa-pen-nib',           type: 'num',  extra: true },
    ]);

    const COLUMN_BY_KEY = Object.freeze(Object.fromEntries(COLUMNS.map(c => [c.key, c])));

    /* ---------- أدوات النصوص والأرقام ---------- */
    function stripTashkeel(text) {
        if (text == null) return '';
        return String(text)
            .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '');
    }

    function normalizeArabic(text) {
        return stripTashkeel(text)
            .replace(/[أإآٱ]/g, 'ا')
            .replace(/ى/g, 'ي')
            .replace(/ة/g, 'ه')
            .replace(/ؤ/g, 'و')
            .replace(/ئ/g, 'ي')
            .toLowerCase()
            .trim();
    }

    function formatNumber(value) {
        return typeof value === 'number' ? value.toLocaleString('en-US') : value;
    }

    function cellText(surah, col) {
        const v = surah ? surah[col.key] : undefined;
        if (v === undefined || v === null || v === '') return PLACEHOLDER;
        if (col.key === 'disconnectedLetters' && v === 'لا') return PLACEHOLDER;
        if (col.emptyListLabel && v === PLACEHOLDER) return col.emptyListLabel;
        if (col.type === 'num' && typeof v === 'number') {
            return (col.key === 'avgWords' || col.key === 'avgLetters') ? v.toFixed(2) : formatNumber(v);
        }
        return String(v);
    }

    function parseLeadingCount(value) {
        if (typeof value === 'number' && Number.isFinite(value)) return value;
        if (typeof value !== 'string') return null;
        const m = value.trim().match(/^(\d+)/);
        return m ? Number(m[1]) : null;
    }

    function splitListItems(text) {
        if (!text || text === PLACEHOLDER || text === '___') return [];
        return String(text)
            .split(/[،,|]/)
            .map(t => t.trim())
            .filter(t => t && t !== PLACEHOLDER && t !== '___');
    }

    function stripParenCount(text) {
        if (text == null) return '';
        return String(text).replace(/\s*\(\d+\)\s*$/g, '').trim();
    }

    function parseFreqItems(text) {
        if (!text || text === PLACEHOLDER || text === '___' || text === 'لا') return [];
        const clean = stripParenCount(text);
        return clean.split('|').map(t => t.trim()).filter(t => t && t !== PLACEHOLDER && t !== '___');
    }

    function mergeVariantName(text) {
        return String(text).replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
    }

    function getColumnTokens(surah, col) {
        const raw = surah ? surah[col.key] : undefined;
        if (raw == null || raw === '' || raw === PLACEHOLDER || raw === '___') return [];
        if (['startPhrase1', 'endPhrase1', 'longestWord', 'shortestWord'].includes(col.key)) {
            const match = /^\((.+)\s+\d+\)$/.exec(raw);
            return match ? [...new Set(match[1].split(['longestWord', 'shortestWord'].includes(col.key) ? '،' : '|').map(item => item.trim()).filter(Boolean))] : [];
        }
        if (col.key === 'uniqueEndLetters') {
            const match = /^\d+\s*\(([^)]+)\)$/.exec(raw);
            return match ? [...new Set(match[1].trim().split(/\s+/))] : [];
        }
        if (col.verse) return [...new Set(raw.split('|').map(optionalText).filter(Boolean))];
        if (col.freqItems) return [...new Set(parseFreqItems(raw))];
        const items = splitListItems(raw);
        if (col.mergeVariants) {
            return [...new Set(items.map(mergeVariantName).filter(Boolean))];
        }
        return [...new Set(items)];
    }

    /* ---------- تطبيع وتحميل قاعدة البيانات ---------- */
    function normalizeCount(value) {
        const count = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value;
        return Number.isSafeInteger(count) && count >= 0 ? count : null;
    }

    function normalizeNonnegativeDecimal(value) {
        const number = typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value.trim()) ? Number(value) : value;
        return Number.isFinite(number) && number >= 0 ? number : null;
    }

    function optionalText(value) {
        const text = typeof value === 'string' ? value.trim() : '';
        return text && text !== PLACEHOLDER && text !== '___' ? text : null;
    }

    function optionalRecordedList(value) {
        return typeof value === 'string' && value.trim() === PLACEHOLDER ? PLACEHOLDER : optionalText(value);
    }

    function normalizeSurah(row) {
        return { ...row, juzCount: normalizeNonnegativeDecimal(row.juzCount), animals: optionalRecordedList(row.animals), colors: optionalRecordedList(row.colors), numbers: optionalRecordedList(row.numbers), prophets: optionalRecordedList(row.prophets), allahNames: optionalRecordedList(row.allahNames), uniqueEndLetters: optionalText(row.uniqueEndLetters), missingLetters: optionalText(row.missingLetters), uniqueLetters: normalizeCount(row.uniqueLetters), avgLetters: normalizeNonnegativeDecimal(row.avgLetters), avgWords: normalizeNonnegativeDecimal(row.avgWords), shortestVerse: optionalText(row.shortestVerse), longestVerse: optionalText(row.longestVerse), shortestWord: optionalText(row.shortestWord), longestWord: optionalText(row.longestWord), endPhrase1: optionalText(row.endPhrase1), startPhrase1: optionalText(row.startPhrase1), mostCommonLastWord: optionalText(row.mostCommonLastWord), mostCommonEndLetter: optionalText(row.mostCommonEndLetter), mostFrequentLetter: optionalText(row.mostFrequentLetter), mostFrequentWord: optionalText(row.mostFrequentWord), firstWord: optionalText(row.firstWord), lastWord: optionalText(row.lastWord), disconnectedLetters: optionalText(row.disconnectedLetters), allah: normalizeCount(row.allah), sajdahs: normalizeCount(row.sajdahs), verses: normalizeCount(row.verses), words: normalizeCount(row.words), letters: normalizeCount(row.letters) };
    }

    function columnNote(col) {
        return col.note ? el('details', { className: 'column-note' },
            el('summary', { text: col.noteTitle || 'طريقة العدّ' }), el('p', { text: col.note })) : null;
    }

    function normalizeData(raw) {
        if (!raw || typeof raw !== 'object') throw new Error('صيغة ملف البيانات غير صالحة');
        if (Array.isArray(raw.surahs)) return raw.surahs.map(normalizeSurah);
        if (!Array.isArray(raw.columns) || !Array.isArray(raw.data)) {
            throw new Error('بنية البيانات غير مكتملة (columns/data مفقودة)');
        }
        const cols = raw.columns;
        return raw.data.map(row => {
            const obj = {};
            for (let i = 0; i < cols.length; i++) obj[cols[i]] = row[i];
            return normalizeSurah(obj);
        });
    }

    async function fetchQuranData(url = 'quran-data.json') {
        if (typeof globalThis !== 'undefined' && globalThis.__QURAN_DATA__) {
            const raw = globalThis.__QURAN_DATA__;
            return { meta: raw.meta || {}, surahs: normalizeData(raw) };
        }
        const res = await fetch(url);
        if (!res.ok) throw new Error('تعذّر تحميل البيانات (' + res.status + ')');
        const raw = await res.json();
        return {
            meta: raw.meta || {},
            surahs: normalizeData(raw),
        };
    }

    async function fetchQuizConfig(url = 'quiz/questions.json') {
        if (typeof globalThis !== 'undefined' && globalThis.__QURAN_QUIZ__) {
            return globalThis.__QURAN_QUIZ__;
        }
        const res = await fetch(url);
        if (!res.ok) throw new Error('تعذّر تحميل قوالب المسابقة (' + res.status + ')');
        return res.json();
    }

    const VALID_DEFAULT_SORTS = new Set([
        'number-asc', 'number-desc', 'revelationOrder-asc',
        'verses-desc', 'verses-asc', 'words-desc', 'name-asc'
    ]);

    /* ---------- إدارة الإعدادات والسمة ---------- */
    function defaultSettings() {
        const allKeys = COLUMNS.map(c => c.key);
        const mainKeys = COLUMNS.filter(c => !c.extra).map(c => c.key);
        return {
            settingsVersion: 2,
            theme: 'system', // 'light' | 'dark' | 'system'
            motion: true,
            density: 'normal',
            fontSize: 14,
            favoritesOnly: false,
            rowExpand: false,
            pinNameCol: true,
            highlightTypeRows: true,
            showStatsBar: true,
            mushafLayout: "auto",
            mushafScale: 100,
            mushafLinks: true,
            defaultSort: 'number-asc',
            visibleColumns: [...allKeys],
            columnOrder: [...mainKeys],
        };
    }

    const THEME_OPTIONS = {
        system: 'تلقائي حسب النظام',
        light: 'فاتح',
        dark: 'غامق',
        desert: 'البيج الصحراوي الدافئ',
        morning: 'الأزرق الصباحي الفاتح',
        emerald: 'الزمردي',
        night: 'الأزرق الليلي',
    };
    const THEMES = new Set(Object.keys(THEME_OPTIONS));
    const PALETTES = new Set(['desert', 'morning', 'emerald', 'night']);

    function sanitizeSettings(raw) {
        const def = defaultSettings();
        if (!raw || typeof raw !== 'object') return def;

        const theme = THEMES.has(raw.theme)
            ? raw.theme
            : def.theme;
        const density = (raw.density === 'normal' || raw.density === 'compact')
            ? raw.density
            : def.density;
        const fontSizeNum = Number(raw.fontSize);
        const fontSize = Number.isFinite(fontSizeNum)
            ? Math.min(20, Math.max(10, Math.round(fontSizeNum)))
            : def.fontSize;
        const defaultSort = VALID_DEFAULT_SORTS.has(raw.defaultSort)
            ? raw.defaultSort
            : def.defaultSort;

        const validCols = new Set(COLUMNS.map(c => c.key));
        const mainSet = new Set(COLUMNS.filter(c => !c.extra).map(c => c.key));

        const visibleColumns = Array.isArray(raw.visibleColumns)
            ? [...new Set(raw.visibleColumns.filter(k => validCols.has(k)))]
            : def.visibleColumns;

        let columnOrder = Array.isArray(raw.columnOrder)
            ? [...new Set(raw.columnOrder.filter(k => mainSet.has(k)))]
            : [...def.columnOrder];
        for (const k of def.columnOrder) {
            if (!columnOrder.includes(k)) columnOrder.push(k);
        }

        return {
            settingsVersion: 2,
            theme,
            motion: typeof raw.motion === 'boolean' ? raw.motion : def.motion,
            density,
            fontSize,
            favoritesOnly: typeof raw.favoritesOnly === 'boolean' ? raw.favoritesOnly : def.favoritesOnly,
            rowExpand: typeof raw.rowExpand === 'boolean' ? raw.rowExpand : def.rowExpand,
            pinNameCol: typeof raw.pinNameCol === 'boolean' ? raw.pinNameCol : def.pinNameCol,
            highlightTypeRows: typeof raw.highlightTypeRows === 'boolean' ? raw.highlightTypeRows : def.highlightTypeRows,
            showStatsBar: typeof raw.showStatsBar === 'boolean' ? raw.showStatsBar : def.showStatsBar,
            defaultSort,
            mushafLayout: ['auto', 'single'].includes(raw.mushafLayout) ? raw.mushafLayout : def.mushafLayout,
            mushafScale: [80, 90, 100, 110, 120].includes(Number(raw.mushafScale)) ? Number(raw.mushafScale) : def.mushafScale,
            mushafLinks: typeof raw.mushafLinks === 'boolean' ? raw.mushafLinks : def.mushafLinks,
            visibleColumns: visibleColumns.length ? visibleColumns : def.visibleColumns,
            columnOrder,
        };
    }

    function safeStorageGet(key) {
        try { return localStorage.getItem(key); } catch (_) { return null; }
    }

    function safeStorageSet(key, value) {
        try { localStorage.setItem(key, value); return true; } catch (_) { return false; }
    }

    function isFileProtocol() {
        return typeof window !== 'undefined' && window.location && window.location.protocol === 'file:';
    }

    function syncFileThemeLinks() {
        if (!isFileProtocol() || typeof document === 'undefined') return;
        for (const a of document.querySelectorAll('.header-links a[href*=".html"]')) {
            const rawHref = a.getAttribute('href') || '';
            if (/^https?:/i.test(rawHref)) continue;
            a.setAttribute('href', pageHref(rawHref));
        }
    }

    function loadSettings() {
        try {
            const saved = JSON.parse(safeStorageGet(STORAGE_KEYS.SETTINGS) || '{}');
            const isLegacyV1 = saved && typeof saved === 'object' && Object.keys(saved).length > 0 && Number(saved.settingsVersion || 0) < 2;
            const clean = sanitizeSettings(saved);
            if (isLegacyV1) {
                clean.visibleColumns = defaultSettings().visibleColumns;
                saveSettings(clean);
            }
            if (isFileProtocol() && typeof window !== 'undefined') {
                const urlTheme = new URLSearchParams(window.location.search).get('theme');
                if (THEMES.has(urlTheme)) clean.theme = urlTheme;
            }
            return clean;
        } catch (_) {
            return defaultSettings();
        }
    }

    function saveSettings(settings) {
        return safeStorageSet(STORAGE_KEYS.SETTINGS, JSON.stringify(sanitizeSettings(settings)));
    }

    function loadFavorites() {
        try {
            const arr = JSON.parse(safeStorageGet(STORAGE_KEYS.FAVORITES) || '[]');
            return new Set(Array.isArray(arr) ? arr.filter(n => Number.isInteger(n)) : []);
        } catch (_) {
            return new Set();
        }
    }

    function saveFavorites(favSet) {
        return safeStorageSet(STORAGE_KEYS.FAVORITES, JSON.stringify([...favSet]));
    }

    function resolveTheme(theme) {
        if (theme === 'night') return 'dark';
        if (PALETTES.has(theme)) return 'light';
        if (theme === 'dark' || theme === 'light') return theme;
        if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
            return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        }
        return 'light';
    }

    function applyThemeToDocument(theme) {
        if (typeof document === 'undefined') return 'light';
        const effective = resolveTheme(theme);
        document.documentElement.setAttribute('data-theme', effective);
        document.documentElement.dataset.themeChoice = theme;
        document.documentElement.setAttribute('data-palette', PALETTES.has(theme) ? theme : '');
        const meta = document.querySelector('meta[name="color-scheme"]');
        if (meta) {
            meta.setAttribute('content', theme === 'system' ? 'light dark' : effective);
        }
        const themeColor = document.querySelector('meta[name="theme-color"]');
        if (themeColor) {
            themeColor.setAttribute('content', effective === 'dark' ? '#16212f' : '#2c3e50');
        }
        syncFileThemeLinks();
        return effective;
    }

    function initThemeSync(onThemeApplied) {
        const current = loadSettings();
        const eff = applyThemeToDocument(current.theme);
        if (typeof onThemeApplied === 'function') onThemeApplied(eff, current.theme);

        if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
            const mq = window.matchMedia('(prefers-color-scheme: dark)');
            const handler = () => {
                const s = loadSettings();
                if (s.theme === 'system') {
                    const nextEff = applyThemeToDocument('system');
                    if (typeof onThemeApplied === 'function') onThemeApplied(nextEff, 'system');
                }
            };
            if (typeof mq.addEventListener === 'function') mq.addEventListener('change', handler);
        }

        if (typeof window !== 'undefined') {
            window.addEventListener('storage', e => {
                if (e.key === STORAGE_KEYS.SETTINGS) {
                    const s = loadSettings();
                    const nextEff = applyThemeToDocument(s.theme);
                    if (typeof onThemeApplied === 'function') onThemeApplied(nextEff, s.theme);
                }
            });
        }
    }

    function saveTheme(theme, settings = loadSettings()) {
        settings.theme = theme;
        saveSettings(settings);
        if (isFileProtocol()) {
            const url = new URL(window.location.href);
            url.searchParams.set('theme', theme);
            window.history.replaceState(window.history.state, '', url);
        }
        return applyThemeToDocument(theme);
    }

    function bindPageThemeButton(btn, onAfterChange) {
        if (!btn) return;
        const label = btn.querySelector('.btn-text, span');
        btn.setAttribute('aria-label', 'اختيار سمة الألوان');
        btn.setAttribute('aria-haspopup', 'dialog');
        btn.setAttribute('aria-controls', 'themeDialog');
        const icon = btn.querySelector('i');
        if (icon) icon.className = 'fa-solid fa-palette';

        function sync(effective, theme) {
            if (label) label.textContent = THEME_OPTIONS[theme];
            btn.setAttribute('aria-label', 'اختيار سمة الألوان · ' + THEME_OPTIONS[theme]);
            btn.classList.toggle('active', effective === 'dark');
            if (typeof onAfterChange === 'function') onAfterChange(effective, theme);
        }

        const choices = Object.entries(THEME_OPTIONS).map(([theme, name]) =>
            el('button', { type: 'button', className: 'theme-choice', dataset: { themeValue: theme }, 'aria-pressed': 'false',
                onClick: () => {
                    const effective = saveTheme(theme);
                    sync(effective, theme);
                    dialog.close();
                },
            }, el('span', { className: 'theme-swatch', 'aria-hidden': 'true' }, iconEl(theme === 'system' ? 'fa-display' : 'fa-circle-half-stroke')),
            el('span', { text: name }))
        );
        const dialog = el('dialog', { id: 'themeDialog', className: 'theme-dialog', 'aria-labelledby': 'themeDialogTitle' },
            el('div', { className: 'theme-dialog-heading' },
                el('h2', { id: 'themeDialogTitle', text: 'سمة الألوان' }),
                el('button', { type: 'button', className: 'theme-close', 'aria-label': 'إغلاق', onClick: () => dialog.close() }, iconEl('fa-xmark'))
            ), el('div', { className: 'theme-choices' }, choices)
        );
        document.body.append(dialog);
        btn.addEventListener('click', () => {
            const current = loadSettings().theme;
            for (const choice of choices) choice.setAttribute('aria-pressed', String(choice.dataset.themeValue === current));
            dialog.showModal();
            choices.find(choice => choice.dataset.themeValue === current)?.focus();
        });
        dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
        btn.addEventListener('themechange', () => {
            const theme = loadSettings().theme;
            sync(resolveTheme(theme), theme);
        });
        initThemeSync(sync);
    }

    /* ---------- أدوات بناء DOM آمنة ---------- */
    function el(tag, props, ...children) {
        const node = document.createElement(tag);
        if (props) {
            for (const [k, v] of Object.entries(props)) {
                if (v == null || v === false) continue;
                if (k === 'className') node.className = v;
                else if (k === 'text') node.textContent = v;
                else if (k === 'dataset' && typeof v === 'object') {
                    for (const [dk, dv] of Object.entries(v)) node.dataset[dk] = dv;
                } else if (k.startsWith('on') && typeof v === 'function') {
                    node.addEventListener(k.slice(2).toLowerCase(), v);
                } else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'autofocus') {
                    node[k] = Boolean(v);
                } else {
                    node.setAttribute(k, v === true ? '' : String(v));
                }
            }
        }
        for (const child of children) {
            if (child == null || child === false) continue;
            if (Array.isArray(child)) {
                for (const c of child) if (c != null && c !== false) node.append(c);
            } else {
                node.append(child);
            }
        }
        return node;
    }

    function iconEl(faClass) {
        return el('i', { className: `fa-solid ${faClass}`, 'aria-hidden': 'true' });
    }

    function renderStatCards(container, cards) {
        if (!container) return;
        container.replaceChildren(...cards.map(([ico, numVal, lbl]) =>
            el('div', { className: 'stat-card' },
                el('div', { className: 'stat-icon' }, iconEl(ico)),
                el('div', { className: 'stat-number', text: String(numVal) }),
                el('div', { className: 'stat-label', text: lbl })
            )
        ));
    }

    function toast(message, duration = 2400) {
        if (typeof document === 'undefined') return;
        let box = document.getElementById('toast');
        if (!box) {
            box = el('div', { id: 'toast', className: 'toast', role: 'status', 'aria-live': 'polite' });
            document.body.appendChild(box);
        }
        box.textContent = message;
        box.classList.add('show');
        clearTimeout(box._t);
        box._t = setTimeout(() => box.classList.remove('show'), duration);
    }

    function pageHref(href, extraParams) {
        const [beforeHash, hash = ''] = String(href || '').split('#');
        const [base, existingQuery = ''] = beforeHash.split('?');
        const params = new URLSearchParams(existingQuery);
        if (extraParams && typeof extraParams === 'object') {
            for (const [k, v] of Object.entries(extraParams)) {
                if (v != null && v !== '') params.set(k, String(v));
            }
        }
        if (isFileProtocol() && typeof document !== 'undefined') {
            const currentTheme = document.documentElement.dataset.themeChoice || document.documentElement.dataset.palette || document.documentElement.dataset.theme;
            if (THEMES.has(currentTheme)) {
                params.set('theme', currentTheme);
            }
        }
        const qs = params.toString();
        return `${base}${qs ? '?' + qs : ''}${hash ? '#' + hash : ''}`;
    }

    let deferredInstallPrompt = null;

    function syncInstallButton() {
        const btn = document.getElementById('btnInstall');
        if (btn) btn.hidden = !deferredInstallPrompt;
    }

    if (typeof window !== 'undefined' && window.isSecureContext && /^https?:$/.test(window.location.protocol)) {
        window.addEventListener('beforeinstallprompt', event => {
            event.preventDefault();
            deferredInstallPrompt = event;
            syncInstallButton();
        });
        window.addEventListener('appinstalled', () => {
            deferredInstallPrompt = null;
            syncInstallButton();
            toast('تم تثبيت التطبيق بنجاح');
        });
    }

    async function promptInstall() {
        const event = deferredInstallPrompt;
        if (!event) return;
        deferredInstallPrompt = null;
        syncInstallButton();
        try {
            await event.prompt();
        } catch (_) {
            toast('تعذّر فتح نافذة التثبيت في المتصفح');
        }
    }

    function initSharedHeader() {
        if (typeof document === 'undefined') return;
        const header = document.querySelector('header.header');
        if (!header || header.dataset.headerReady === '1') return;
        header.dataset.headerReady = '1';

        const activePage = document.body?.dataset?.page || '';
        const nav = document.getElementById('mainNav');
        if (nav) {
            nav.replaceChildren(...NAV_ITEMS.map(item => {
                const isActive = item.id === activePage;
                const href = (item.tutorial && activePage === 'index') ? '#tutorial' : item.href;
                const attrs = {
                    href: item.external ? href : pageHref(href),
                    'aria-current': isActive ? 'page' : null,
                    id: item.tutorial ? 'btnTutorial' : null,
                    target: item.external ? '_blank' : null,
                    rel: item.external ? 'noopener noreferrer' : null,
                };
                return el('a', attrs, el('i', { className: item.icon, 'aria-hidden': 'true' }), ' ', item.label);
            }));
            syncFileThemeLinks();
        }

        const burger = document.getElementById('navBurger');
        if (burger && nav) {
            const setOpen = (open) => {
                nav.classList.toggle('open', open);
                burger.setAttribute('aria-expanded', String(open));
                const ico = burger.querySelector('i');
                if (ico) ico.className = `fa-solid ${open ? 'fa-xmark' : 'fa-bars'}`;
            };
            burger.addEventListener('click', () => setOpen(!nav.classList.contains('open')));
            nav.addEventListener('click', e => {
                if (e.target.closest('a')) setOpen(false);
            });
            document.addEventListener('click', e => {
                if (nav.classList.contains('open') && !header.contains(e.target)) setOpen(false);
            });
            document.addEventListener('keydown', e => {
                if (e.key === 'Escape' && nav.classList.contains('open')) setOpen(false);
            });
        }

        const tools = document.querySelector('.header-tools');
        const isStandalone = typeof window !== 'undefined' && (
            (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) ||
            window.navigator.standalone === true
        );
        if (tools && window.isSecureContext && /^https?:$/.test(window.location.protocol) && !isStandalone && !document.getElementById('btnInstall')) {
            const btnInstall = el('button', {
                type: 'button',
                className: 'btn btn-install',
                id: 'btnInstall',
                'aria-label': 'تثبيت التطبيق',
                hidden: true,
                onclick: promptInstall,
            }, iconEl('fa-download'), ' ', el('span', { className: 'btn-text', text: 'تثبيت' }));
            const themeBtn = document.getElementById('btnTheme') || document.getElementById('btnThemePage');
            tools.insertBefore(btnInstall, themeBtn || null);
            syncInstallButton();
        }
    }

    if (typeof document !== 'undefined') {
        document.addEventListener('DOMContentLoaded', initSharedHeader);
        registerServiceWorker();
    }

    /* ---------- تسجيل Service Worker وإشعار التحديث ---------- */
    function registerServiceWorker() {
        if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
        if (typeof window === 'undefined' || !window.isSecureContext || !/^https?:$/.test(window.location.protocol)) return;
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('sw.js').then(reg => {
                reg.addEventListener('updatefound', () => {
                    const nw = reg.installing;
                    if (!nw) return;
                    nw.addEventListener('statechange', () => {
                        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
                            toast('يتوفّر تحديث جديد للتطبيق — أعد تحميل الصفحة لتطبيقه', 4000);
                        }
                    });
                });
            }).catch(() => {});
        });
    }

    return {
        PLACEHOLDER,
        STORAGE_KEYS,
        NAV_ITEMS,
        ARABIC_ALPHABET,
        alphabetLetter,
        COLUMNS,
        COLUMN_BY_KEY,
        stripTashkeel,
        normalizeArabic,
        formatNumber,
        cellText,
        columnNote,
        parseLeadingCount,
        splitListItems,
        stripParenCount,
        parseFreqItems,
        mergeVariantName,
        getColumnTokens,
        normalizeData,
        fetchQuranData,
        fetchQuizConfig,
        defaultSettings,
        sanitizeSettings,
        loadSettings,
        saveSettings,
        loadFavorites,
        saveFavorites,
        resolveTheme,
        applyThemeToDocument,
        initThemeSync,
        saveTheme,
        bindPageThemeButton,
        isFileProtocol,
        pageHref,
        initSharedHeader,
        safeStorageGet,
        safeStorageSet,
        el,
        iconEl,
        renderStatCards,
        toast,
        registerServiceWorker,
    };
}));
