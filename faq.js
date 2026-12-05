/* =====================================================================
   صفحة الأسئلة الشائعة والمعلومات السريعة (faq.js)
   ===================================================================== */
(function () {
    'use strict';

    const C = window.QuranCore;
    const { el, iconEl, formatNumber } = C;

    const FAQ = [
        ['ما هذا الموقع؟', 'قاعدة بيانات تفاعلية تعرض جميع سور القرآن الكريم الـ114 مع 48 حقلًا وإحصاءً لكل سورة، قابلة للبحث والفرز والتصفية والتصدير إلى Excel، إضافةً إلى صفحة رسوم بيانية ومسابقة تفاعلية.'],
        ['ما رواية النص المعتمدة؟', 'جميع البيانات وفق رواية حفص عن عاصم وإحصاءات مصحف المدينة المنورة ١٤٤١هـ، وهي الرواية الأكثر انتشارًا في العالم الإسلامي.'],
        ['ما الفرق بين السور المكية والمدنية؟', 'في هذه القاعدة 86 سورة مكية و28 سورة مدنية.', 'type'],
        ['ما المقصود بـ«الحروف المقطعة»؟', 'وردت الحروف المقطعة في فواتح 29 سورة، منها «الم» و«الر» و«حم».', 'disconnectedLetters'],
        ['كم عدد سجدات التلاوة؟', 'سجدات التلاوة 15 سجدة في 14 سورة (سورة الحج بها سجدتان).'],
        ['كم مرة ذُكر اسم النبي موسى عليه السلام؟', 'وردَ اسم «موسى» صراحةً في 34 سورة من القرآن الكريم، وهو أكثر الأنبياء ذكرًا بالاسم.'],
        ['كم عدد آيات وكلمات وحروف القرآن؟', 'عدد الآيات 6,236 آية، والكلمات 77,802 كلمة، والحروف 322,552 حرفًا وفق بيانات القاعدة، وتظهر الإجماليات أسفل الجدول وتتفاعل مباشرة مع البحث والتصفية.'],
        ['كيف أبحث في البيانات؟', 'يدعم البحث التطابق العربي الذكي (يتجاهل التشكيل واختلافات الهمزة مثل أ/إ/آ/ا)، ويبحث في جميع الحقول، مع زر × لمسح البحث فورًا.'],
        ['كيف أفرز وأصفّي الجدول؟', 'انقر على عنوان أي عمود لترتيبه تصاعديًا أو تنازليًا، واضغط أيقونة ▼ بجانب العنوان لفتح قائمة القيم الفريدة والبحث داخلها لتصفية العمود.'],
        ['كيف أتحكم بالأعمدة وترتيبها؟', 'تظهر جميع الأعمدة الـ48 افتراضيًا، ومن «الإعدادات» يمكنك إظهار أو إخفاء الأعمدة، وسحب المقبض ⋮⋮ لإعادة ترتيبها بالماوس أو اللمس، وتثبيت عمود اسم السورة وتحديد الترتيب الافتراضي، ويُحفظ كل ذلك تلقائيًا.'],
        ['ما هي «البيانات الإضافية» (مصحف ١٤٤١)؟', 'أعمدة إحصائية إضافية تشمل الأجزاء والأحزاب والصفحات والأسطر والنقاط وعلامات الوقف وحركات التشكيل، وتظهر افتراضيًا مع إمكانية إخفائها أو إظهارها من «الإعدادات».'],
        ['كيف أغيّر حجم الخط والمظهر؟', 'من الإعدادات: منزلق حجم الخط (من 10 إلى 20px)، واختيار السمة (تلقائي حسب النظام / فاتح / داكن)، وكثافة الجدول، وتوسعة الصفوف، وتمييز السور المكية والمدنية، وإظهار شريط الملخص الإحصائي.'],
        ['كيف تعمل المسابقة؟', 'اختر المستوى ومجال الأسئلة ونوعها. يمكنك اختيار سورة أو جزء للتدرّب على الآية السابقة أو التالية، أو الإجابة عن إحصاءات السور. يعرض التصحيح شواهد الآيات وروابطها في المصحف، ويتيح سجل المحاولات مراجعتها لاحقًا.'],
        ['ماذا تعرض صفحة الإحصائيات؟', 'تعرض ملخصًا لإجماليات السور والسجدات، ورسومًا قابلة للفرز للسور والمذكورات والحروف والكلمات والتشكيل. يمكنك اختيار الأكثر أو الأقل، وتحديد عدد العناصر ودمج القيم المتشابهة.'],
        ['ما هي الصفحات الإضافية الجديدة؟', 'تضم المنصة صفحات: «مقارنة السور» للمقارنة جنبًا إلى جنب، و«الكشّاف» لتصفح الأنبياء والأسماء الحسنى والأرقام والألوان والحيوانات، و«ترتيب النزول» (1 ← 114)، و«الحروف والتشكيل» لاكتشاف الحروف غير المذكورة وإحصاءات مصحف ١٤٤١هـ.'],
        ['كيف أصدّر البيانات؟', 'استخدم زر «Excel» في الترويسة العلوية لتنزيل البيانات المعروضة (أو القاعدة كاملةً) بصيغة جدول Excel منسّق.'],
        ['هل المفضلة وتفضيلاتي محفوظة؟', 'نعم، تُحفظ المفضلة وجميع إعدادات العرض في متصفحك تلقائيًا عبر LocalStorage.'],
        ['هل يعمل الموقع دون إنترنت وهل يمكن تثبيته؟', 'نعم، التطبيق يدعم تقنية PWA؛ استخدم زر «تثبيت» في الترويسة لتثبيته على جهازك والعمل دون اتصال بالإنترنت.'],
        ['من أعدّ هذا المشروع؟', 'إعداد وتطوير: م/ عامر الحلحلي، والمشروع مفتوح المصدر على GitHub.'],
    ];

    function renderFaq() {
        const list = document.getElementById('faqList');
        const items = FAQ.map(([q, a, field]) => {
            const summary = el('summary', { className: 'faq-q' },
                el('span', { className: 'faq-q-text' }, iconEl('fa-circle-question q-icon'), q),
                iconEl('fa-chevron-down chev')
            );
            const body = el('div', { className: 'faq-a' }, el('p', { text: a }));
            if (field) body.append(el('a', {
                href: C.pageHref('methodology.html#field-' + field),
                text: 'شرح الحقل في الدليل'
            }));
            return el('details', { className: 'faq-item' }, summary, body);
        });
        list.replaceChildren(...items);

        const toggleBtn = document.getElementById('faqToggleAll');
        const syncToggleState = () => {
            const allDetails = [...list.querySelectorAll('details.faq-item')];
            const allOpen = allDetails.length > 0 && allDetails.every(d => d.open);
            toggleBtn.setAttribute('aria-expanded', String(allOpen));
        };

        toggleBtn.addEventListener('click', () => {
            const expand = toggleBtn.getAttribute('aria-expanded') !== 'true';
            list.querySelectorAll('details.faq-item').forEach(d => { d.open = expand; });
            syncToggleState();
        });

        list.addEventListener('toggle', syncToggleState, { capture: true });
    }

    async function renderInfo() {
        const box = document.getElementById('quickInfo');
        try {
            const { surahs } = await C.fetchQuranData();
            const sum = k => surahs.reduce((a, s) => a + (typeof s[k] === 'number' ? s[k] : 0), 0);
            const cards = [
                ['fa-book-quran', formatNumber(surahs.length), 'سورة'],
                ['fa-kaaba', formatNumber(surahs.filter(s => s.type === 'مكية').length), 'مكية'],
                ['fa-moon', formatNumber(surahs.filter(s => s.type === 'مدنية').length), 'مدنية'],
                ['fa-list-ol', formatNumber(sum('verses')), 'آية'],
                ['fa-font', formatNumber(sum('words')), 'كلمة'],
                ['fa-person-praying', surahs.some(s => s.sajdahs == null) ? 'الإجمالي غير مكتمل' : formatNumber(sum('sajdahs')), 'سجدة'],
            ];
            C.renderStatCards(box, cards);
        } catch (_) {
            box.hidden = true;
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        C.bindPageThemeButton(document.getElementById('btnThemePage'));
        renderFaq();
        renderInfo();
    });

    C.registerServiceWorker();
})();
