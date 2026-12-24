const sys = () => {
  const o = []; let e = 0, w = 0;
  for (let i = 0; i < 90; i++) {
    const t = `${String(8 + Math.floor(i / 12)).padStart(2, '0')}:${String((i * 5) % 60).padStart(2, '0')}`;
    if ([7, 19, 28, 41, 55, 68, 82].includes(i)) o.push(`${t} ERROR ${['disk full', 'player lost', 'no response', 'bad password', 'disk full', 'map broken', 'no response'][e++]}`);
    else if ([12, 33, 50, 61, 77].includes(i)) o.push(`${t} WARN slow network ${++w}`); else o.push(`${t} INFO player ${100 + i} online`);
  }
  return o.join('\n') + '\n';
};
module.exports = {
  sys,
  n: 2, title: 'Командний рядок: файли', short: 'Файли', ep: 'Епізод 2 · Порядок із хаосу',
  goal: 'Створювати, змінювати, копіювати й шукати файли та з’єднувати команди в конвеєр',
  outcomes: ['Пишу у файл через `>` і `>>`', 'Копіюю, переміщую, видаляю: `cp`, `mv`, `rm`', 'Працюю з групою файлів через `*`', 'Шукаю в тексті через `grep` і конвеєр `|`'],
  world(c) {
    c.w('nova/docs/guide.txt', 'Довідник агента: спершу дивись, потім видаляй.\n'); c.w('nova/docs/rules.txt', 'Правило 1: rm не має кошика.\n');
    c.w('nova/inbox/report1.txt', 'Звіт 1\n'); c.w('nova/inbox/report2.txt', 'Звіт 2\n'); c.w('nova/inbox/draft.txt', 'Чернетка третього звіту\n');
    for (const i of [1, 2, 3]) c.w(`nova/inbox/photo${i}.png`, 'PNG\n'); c.w('nova/inbox/my photo.png', 'PNG\n');
    for (const f of ['virus.tmp', 'old.tmp', 'cache.tmp']) c.w('nova/inbox/' + f, 'сміття\n'); c.w('nova/trash/a.bin', '0\n'); c.w('nova/trash/b.bin', '1\n');
    c.w('nova/logs/system.log', sys());
  },
  tasks: [
    { t: 'Порожні файли', cd: '~/nova', b: 'База відновлена, але в ній безлад. Почнемо з нових файлів. `touch` створює порожній файл.',
      s: [['Створи `notes.txt` і `todo.txt` у `~/nova`', (c) => c.file('nova/notes.txt') && c.file('nova/todo.txt')], ['Переконайся, що вони з’явилися', (c) => c.ran(/^(ls|dir|tree)/)]],
      h: 'Можна обидва одразу: `touch notes.txt todo.txt`', sol: ['touch notes.txt todo.txt', 'ls'] },
    { t: 'Перший запис', b: '`echo` друкує текст на екран. А знак `>` спрямовує його **у файл**.',
      s: [['Запиши будь-яку фразу в `notes.txt` через `echo` і `>`', (c) => c.ran(/^echo .* > .*notes\.txt/) && c.lines('nova/notes.txt') >= 1], ['Прочитай файл', (c) => c.ran(/^(cat|type) .*notes\.txt/)]],
      h: '`echo "Server Alpha works" > notes.txt` — текст беремо в лапки.', sol: ['echo "Server Alpha works" > notes.txt', 'cat notes.txt'] },
    { t: 'Дописати, а не стерти', b: 'Подвійний знак `>>` додає рядок у кінець файлу й береже те, що вже є.',
      s: [['Допиши в `notes.txt` ще два рядки через `>>`', (c) => c.lines('nova/notes.txt') >= 3 && c.ran(/>> .*notes\.txt/)], ['Прочитай: має бути щонайменше 3 рядки', (c) => c.ran(/^(cat|type) .*notes\.txt/)]],
      h: '`echo "Second line" >> notes.txt` — і ще раз з іншим текстом.', sol: ['echo "Beta is broken" >> notes.txt', 'echo "Need a fix" >> notes.txt', 'cat notes.txt'] },
    { t: 'Небезпечна стрілка', b: 'А тепер подивись, чому з одинарним `>` треба бути обережним.',
      s: [['Запиши в `todo.txt` слово через `>`', (c) => c.ran(/^echo .* > .*todo\.txt/)], ['Запиши туди ж **інше** слово, знову через `>`', (c) => c.st.ran.filter((r) => /^echo .* > .*todo\.txt/.test(r.c)).length >= 2], ['Прочитай файл. Куди подівся перший запис?', (c) => c.ran(/^(cat|type) .*todo\.txt/)]],
      h: 'Двічі `echo … > todo.txt` з різними словами, потім `cat todo.txt`', sol: ['echo "one" > todo.txt', 'echo "two" > todo.txt', 'cat todo.txt'] },
    { t: 'Редактор nano', b: 'Для довшого тексту є редактор просто в терміналі. Відкриється вікно: пиши, а тоді тисни **Зберегти** (або Ctrl+S).',
      s: [['Відкрий `todo.txt`: `nano todo.txt`', (c) => c.ran(/^(nano|edit|code|vim?|notepad) .*todo\.txt/)], ['Напиши список щонайменше з 3 рядків і збережи', (c) => c.lines('nova/todo.txt') >= 3]],
      h: '`nano todo.txt`, кожен пункт — з нового рядка, потім кнопка «Зберегти».', sol: ['nano todo.txt', { w: '~/nova/todo.txt', c: '1. clean inbox\n2. read logs\n3. build site\n' }] },
    { t: 'Резервна копія', b: 'Перед небезпечною роботою роблять копію. `cp ЗВІДКИ КУДИ`. Для папок потрібен параметр `-r`.',
      s: [['Скопіюй `notes.txt` у `notes.bak.txt`', (c) => c.file('nova/notes.bak.txt') && c.file('nova/notes.txt')], ['Скопіюй папку `docs` у `docs-backup`', (c) => c.file('nova/docs-backup/guide.txt') && c.dir('nova/docs')]],
      h: '`cp notes.txt notes.bak.txt` і `cp -r docs docs-backup`', sol: ['cp notes.txt notes.bak.txt', 'cp -r docs docs-backup'] },
    { t: 'Нові імена', b: 'Окремої команди «перейменувати» немає: файл просто **переміщують** під новим іменем через `mv`. Назву з пробілом беруть у лапки.',
      s: [['Перейменуй `inbox/draft.txt` на `inbox/report3.txt`', (c) => c.file('nova/inbox/report3.txt') && !c.ex('nova/inbox/draft.txt')], ['Перейменуй `inbox/my photo.png` на `inbox/photo4.png`', (c) => c.file('nova/inbox/photo4.png') && !c.ex('nova/inbox/my photo.png')]],
      h: '`mv "inbox/my photo.png" inbox/photo4.png` — лапки навколо шляху з пробілом.', sol: ['mv inbox/draft.txt inbox/report3.txt', 'mv "inbox/my photo.png" inbox/photo4.png'] },
    { t: 'Сортувальник', b: 'Зірочка `*` замінює будь-які символи. Одна команда перенесе хоч тисячу файлів.',
      s: [['Створи папки `reports` та `images`', (c) => c.dir('nova/reports') && c.dir('nova/images')], ['Перенеси всі звіти: `inbox/report*.txt`', (c) => [1, 2, 3].every((i) => c.file(`nova/reports/report${i}.txt`)) && !c.ex('nova/inbox/report1.txt')], ['Перенеси всі фото в `images`', (c) => [1, 2, 3, 4].every((i) => c.file(`nova/images/photo${i}.png`)) && !c.ex('nova/inbox/photo1.png')]],
      h: '`mv inbox/report*.txt reports/`, а для фото — те саме з `photo*.png`', sol: ['mkdir reports images', 'mv inbox/report*.txt reports/', 'mv inbox/photo*.png images/'] },
    { t: 'Прибирання', b: 'У терміналі **немає кошика**: `rm` видаляє назавжди. Тому спершу подивись, а тоді видаляй.',
      s: [['Видали лише `inbox/virus.tmp`', (c) => !c.ex('nova/inbox/virus.tmp')], ['Одним махом видали решту `.tmp` у `inbox`', (c) => c.ls('nova/inbox').every((f) => !/\.tmp$/.test(f)) && c.dir('nova/inbox')], ['Видали папку `trash` разом із вмістом', (c) => !c.ex('nova/trash')], ['Переконайся, що `docs` на місці', (c) => c.ran(/^(ls|dir|tree)/) && c.dir('nova/docs')]],
      h: '`rm inbox/*.tmp` для файлів, `rm -r trash` для папки.', sol: ['rm inbox/virus.tmp', 'rm inbox/*.tmp', 'rm -r trash', 'ls'] },
    { t: 'Голка в копиці', b: 'У журналі 90 рядків, і десь там помилки. `grep СЛОВО файл` показує лише рядки з цим словом.',
      s: [['Знайди рядки з `ERROR` у `logs/system.log`', (c) => c.ran(/^grep .*ERROR .*system\.log/)], ['Збережи їх у файл `errors.txt`', (c) => c.lines('nova/errors.txt') === 7]],
      h: 'Додай перенаправлення: `grep ERROR logs/system.log > errors.txt`', sol: ['grep ERROR logs/system.log', 'grep ERROR logs/system.log > errors.txt'] },
    { t: 'Конвеєр', b: 'Вертикальна риска `|` передає результат однієї команди іншій. `wc -l` рахує рядки.',
      s: [['Дізнайся, скільки в журналі рядків із `WARN`: `grep … | wc -l`', (c) => c.ran(/^grep .*WARN/) && c.ran(/^wc -l/)], ['Запиши це число у файл `warn-count.txt`', (c) => c.rd('nova/warn-count.txt').trim() === '5']],
      h: '`grep WARN logs/system.log | wc -l` виведе число. Його можна записати через `echo ЧИСЛО > warn-count.txt`', sol: ['grep WARN logs/system.log | wc -l', 'echo 5 > warn-count.txt'] },
    { t: 'БОС: Сайт-візитка', p: 1.5, b: 'Збери невеликий сайт, не торкаючись мишки. Він стане основою проєкту в наступних епізодах.',
      s: [['Створи `~/site` з папками `css` та `img`', (c) => c.dir('site/css') && c.dir('site/img')], ['Створи `~/site/css/style.css`', (c) => c.file('site/css/style.css')], ['У `~/site/index.html` напиши заголовок `<h1>` і абзац `<p>`', (c) => /<h1>[^<]+<\/h1>/i.test(c.rd('site/index.html')) && /<p>[^<]+<\/p>/i.test(c.rd('site/index.html'))], ['Скопіюй `photo1.png` з `~/nova/images` у `~/site/img`', (c) => c.file('site/img/photo1.png') && c.file('nova/images/photo1.png')]],
      h: 'Почни з `mkdir -p ~/site/css ~/site/img`. HTML зручно писати через `nano ~/site/index.html`: `<h1>Nova</h1>`', sol: ['mkdir -p ~/site/css ~/site/img', 'touch ~/site/css/style.css', { w: '~/site/index.html', c: '<h1>Nova</h1>\n<p>Hello from terminal</p>\n' }, 'cp images/photo1.png ~/site/img'] },
    { t: 'Початок і кінець', bonus: true, b: 'Великі файли не читають повністю. `head` показує початок, `tail` — кінець.',
      s: [['Покажи перші 3 рядки `~/nova/logs/system.log`', (c) => c.ran(/^head (-n 3|-3) .*system\.log|^head .*system\.log (-n 3|-3)/)], ['Покажи останні 5 рядків', (c) => c.ran(/^tail (-n 5|-5) .*system\.log|^tail .*system\.log (-n 5|-5)/)]],
      h: '`head -n 3 ~/nova/logs/system.log`', sol: ['head -n 3 ~/nova/logs/system.log', 'tail -n 5 ~/nova/logs/system.log'] },
    { t: 'Рейтинг помилок', bonus: true, b: 'Склади конвеєр із трьох частин: взяти журнал, лишити помилки `disk full`, порахувати.',
      s: [['Запиши кількість помилок `disk full` одразу у файл `~/disk.txt`, без `echo`', (c) => /^2$/.test(c.rd('disk.txt').trim()) && !c.ran(/^echo .*disk\.txt/)]],
      h: '`grep "disk full" ~/nova/logs/system.log | wc -l > ~/disk.txt`', sol: ['grep "disk full" ~/nova/logs/system.log | wc -l > ~/disk.txt'] },
  ],
  slides: [
    { k: 'hero', t: 'Файли під контролем', sub: 'Створюй, копіюй, шукай і знищуй — однією командою', n: ['Привітання, тема вголос.', 'Зв’язок із минулим уроком: попроси згадати 4 команди навігації.'] },
    { k: 'points', t: 'Де це рятує', items: ['Знайти помилку в журналі сервера на **мільйон рядків** — одна команда', 'Розкласти 500 завантажених файлів по папках', 'Зробити копію проєкту перед експериментом', 'Автоматизувати нудне: команди можна зберегти у скрипт'], n: ['Запитай: у кого папка «Завантаження» — справжнє звалище? Скільки там файлів?'] },
    { k: 'cmds', t: 'Набір майстра', rows: [['touch a.txt', 'створити порожній файл'], ['cp a.txt b.txt', 'копіювати'], ['mv a.txt docs/', 'перемістити або перейменувати'], ['rm a.txt', 'видалити назавжди'], ['nano a.txt', 'відкрити редактор']], note: 'Порядок завжди однаковий: **звідки → куди**', n: ['Окремо про rm: кошика немає. Попроси придумати, як себе убезпечити.'] },
    { k: 'compare', t: 'Одна стрілка чи дві?', l: { t: 'Перезаписати', c: 'echo "A" > file.txt', d: 'Старий вміст зникає. У файлі лишиться тільки A' }, r: { t: 'Дописати', c: 'echo "A" >> file.txt', d: 'Новий рядок стане в кінець. Старе збережеться' }, n: ['Аналогія: > — новий аркуш, >> — наступний рядок у зошиті.'] },
    { k: 'poll', q: 'У файлі 100 рядків. Ти виконав `echo "hi" > file.txt`. Скільки рядків тепер?', o: ['101', '100', '1', '0'], a: 2, why: 'Одинарна стрілка перезаписує файл повністю.', n: ['Це найдорожча помилка новачків. Розбери неправильні відповіді без осуду.'] },
    { k: 'flow', t: 'Конвеєр: команди працюють у команді', nodes: [['cat', 'читає файл'], ['grep ERROR', 'лишає потрібне'], ['wc -l', 'рахує рядки']], note: '`cat system.log | grep ERROR | wc -l` → **7**', n: ['Аналогія: конвеєр на заводі. Кожна команда робить одну річ, але добре.'] },
    { k: 'demo', t: 'Демонстрація наживо', setup(c) { module.exports.world(c); }, script: [
      { c: 'cd nova', say: 'Заходимо в проєкт.' }, { c: 'ls inbox', say: 'Ось безлад. Що тут зайве?' }, { c: 'echo "Hello" > hi.txt', say: 'Екран мовчить, бо текст пішов у файл.' }, { c: 'cat hi.txt', say: 'Перевіряємо.' }, { c: 'echo "Again" >> hi.txt', say: 'Дві стрілки — дописуємо. Скільки рядків буде?' }, { c: 'cat hi.txt', say: 'Два рядки.' }, { c: 'cp hi.txt copy.txt', say: 'Звідки → куди.' }, { c: 'ls inbox/*.tmp', say: 'Спершу дивимось, що підпадає під маску, і лише потім видаляємо.' }, { c: 'rm inbox/*.tmp', say: 'Без кошика. Назавжди.' }, { c: 'grep ERROR logs/system.log', say: '90 рядків перетворились на 7.' }, { c: 'grep ERROR logs/system.log | wc -l', say: 'А тут — лише відповідь.' }],
      n: ['Перед rm запитай групу: як перевірити, що саме видалиться?'] },
    { k: 'poll', q: 'Що видалить `rm photo*` ?', o: ['Лише файл photo', 'Файл із назвою photo*', 'Усе, що починається з photo', 'Усі фото на диску'], a: 2, why: 'Зірочка — будь-яке продовження назви, але тільки в поточній папці.', n: ['Запитай, як видалити лише .png.'] },
    { k: 'talk', t: 'Мозковий штурм', q: 'Є 1000 файлів: домашні завдання, фото й меми. Які 3–4 команди наведуть лад? Складіть план у парах.', n: ['Запиши команди на дошці з голосу студентів.'] },
    { k: 'mission', t: 'Твоя місія', items: ['12 завдань і 2 бонусні', 'Дивись на дерево файлів праворуч — воно змінюється наживо', 'Помилився? Кнопка «Почати завдання заново» все поверне', 'Фініш — справжній сайт-візитка'], n: ['Нагадай створити новий репозиторій для цього уроку.', 'Хто закінчить першим — допомагає сусідові словами, не руками.'] },
  ],
  quiz: [
    { q: 'Як дописати рядок, не стерши файл?', o: ['`>`', '`>>`', '`|`', '`&&`'], a: 1 }, { q: 'Як перейменувати a.txt на b.txt?', o: ['`cp a.txt b.txt`', '`rename a b`', '`mv a.txt b.txt`', '`rm a.txt b.txt`'], a: 2 },
    { q: 'Куди потрапляє файл після `rm`?', o: ['У кошик', 'У папку trash', 'Нікуди, він зникає', 'У буфер'], a: 2 }, { q: 'Що робить `|` ?', o: ['Передає результат наступній команді', 'Зупиняє команду', 'Створює файл', 'Коментує рядок'], a: 0 },
  ],
  reflect: ['Яка команда сьогодні найнебезпечніша і чому?', 'Де в реальному житті знадобиться `grep`?', 'Що було складніше: шлях, лапки чи зірочка?'],
  hw: { t: 'Прибиральник', d: ['Створи папку `practice` і в ній командами — 10 файлів: 4 `.txt`, 3 `.png`, 3 `.tmp`.', 'Розклади `.txt` і `.png` по окремих папках, `.tmp` видали. Використай `*`.', 'Запиши всі свої команди у файл `commands.txt`.', 'Додай скриншот дерева до й після.'], out: 'Файл commands.txt і два скриншоти в MyStat', crit: 'Є `*`, `mv`, `rm`; команди в правильному порядку; видно результат' },
  next: 'Наступної зустрічі — Git: машина часу для коду. Зламаєш проєкт — і повернеш його за одну команду.',
};
