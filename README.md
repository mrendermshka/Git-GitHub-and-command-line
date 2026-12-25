<p><img src="shared/ui/img/icon.png" width="96" alt="GitQuest"></p>

# GitQuest

Навчальна гра про командний рядок, Git і GitHub для 14–16 років: 8 уроків по 80 хвилин, останній — екзамен. Студенти друкують справжні команди, їх виконує справжній Git у безпечній папці.

- **Release Teacher** (Master): презентація з демонстрацією наживо, прогрес групи, пропоновані оцінки, чеклист заняття, виставлення оцінок, кристалів і ДЗ у LogBook.
- **Release Student** (Slave): трансляція презентації, завдання на весь екран без вставляння, підказки, збереження прогресу.

**Завантажити:** [Release Teacher](https://github.com/mrendermshka/Git-GitHub-and-command-line/releases/latest/download/Release-Teacher.exe) · [Release Student](https://github.com/mrendermshka/Git-GitHub-and-command-line/releases/latest/download/Release-Student.exe) (Windows 10/11, 64-біт). Усі версії: [Releases](https://github.com/mrendermshka/Git-GitHub-and-command-line/releases/latest).

Як користуватися: [ІНСТРУКЦІЯ.md](ІНСТРУКЦІЯ.md).

## Теми уроків

Одна зустріч — два уроки по 80 хвилин із перервою 10 хвилин.

| Зустріч | Урок | Тема | Що вивчаємо |
|---|---|---|---|
| 1 | 1 | **Командний рядок: навігація** | `pwd`, `ls`, `cd`, `cat`, `mkdir`, `tree`; повний і відносний шлях; приховані файли |
| 1 | 2 | **Командний рядок: файли** | `touch`, `echo`, `>` і `>>`, `nano`, `cp`, `mv`, `rm`, зірочка `*`, пошук `grep`, конвеєр |
| 2 | 3 | **Git: перший репозиторій** | `git config`, `init`, `status`, `add`, `commit`, `diff`, `log`; змістовні повідомлення комітів |
| 2 | 4 | **Git: історія та виправлення помилок** | `git show`, `restore`, `revert`, `commit --amend`, `reset --soft`, `blame`; файл `.gitignore` |
| 3 | 5 | **GitHub: код у хмарі** | `git remote`, `push`, `clone`, `pull`, `fetch`; README у Markdown; безпека паролів і ключів |
| 3 | 6 | **Гілки: паралельні всесвіти** | `git branch`, `switch`, `merge`; граф історії; гілки на GitHub |
| 4 | 7 | **Команда: конфлікти та Pull Request** | відхилений `push`, конфлікти злиття, `merge --abort`, Pull Request, рецензія |
| 4 | 8 | **Екзамен: Хранитель коду** | увесь шлях проєкту самостійно, 10 запитань з теорії, сертифікат |

У кожному уроці: презентація з демонстрацією, 10–13 основних завдань, бонусні (уроки 1–7), бліцопитування та самостійна робота.

## Запуск із коду

Потрібні Node.js 20+ і встановлений Git for Windows.

```powershell
npm install
npm run vendor      # збирає переносний git у vendor/git
npm run master      # програма викладача
npm run slave       # програма студента
```

## Перевірка і збірка

```powershell
npm test              # усі уроки еталонними розв'язками на справжньому git
npm run test:e2e      # повний урок: викладач і двоє студентів; LogBook на імітації
npm run build:teacher # dist/master/Release Teacher.exe
npm run build:student # dist/slave/Release Student.exe
```

Якщо шлях до папки проєкту дуже довгий, пакувальник NSIS не знайде своїх файлів: перенеси проєкт ближче до кореня диска.

## Будова

- `master/`, `slave/` — дві програми Electron, зв'язок через WebSocket (TCP 47800), пошук уроку в мережі через UDP 47801.
- `shared/content/` — уроки: слайди, завдання, перевірки, домашні; `vary.js` — свої назви для кожного студента; `checks.js` — швидкі запитання.
- `master/logbook.js` — план і відправка в LogBook, `master/logbook-window.js` — вікно входу, `test/lb-mock.js` — імітація журналу для перевірок.
- `shared/shell.js` — термінал і доступ до git, `shared/engine.js` — завдання, бали, збереження.

## Чужі матеріали

Git for Windows (GPL-2.0) і Git Credential Manager (MIT) входять у готові програми без змін: [git-for-windows/git](https://github.com/git-for-windows/git), [git-credential-manager](https://github.com/git-ecosystem/git-credential-manager). Шрифти Unbounded, Manrope і JetBrains Mono — SIL OFL 1.1, тексти ліцензій у `shared/ui/fonts/`. Логотип Git — Jason Long, CC BY 3.0. Логотипи GitHub та IT STEP Academy належать їхнім власникам.
