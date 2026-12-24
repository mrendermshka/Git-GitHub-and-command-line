<p><img src="shared/ui/img/icon.png" width="96" alt="GitQuest"></p>

# GitQuest

Навчальна гра про командний рядок, Git і GitHub для 14–16 років: 8 уроків по 80 хвилин, останній — екзамен. Студенти друкують справжні команди, їх виконує справжній Git у безпечній папці.

- **Release Teacher** (Master): презентація з демонстрацією наживо, прогрес групи, пропоновані оцінки, чеклист заняття.
- **Release Student** (Slave): трансляція презентації, завдання на весь екран без вставляння, підказки, збереження прогресу.

**Завантажити:** [Release Teacher.exe](../../raw/main/Release%20Teacher.exe) · [Release Student.exe](../../raw/main/Release%20Student.exe) (Windows 10/11, 64-біт)

Як користуватися: [ІНСТРУКЦІЯ.md](ІНСТРУКЦІЯ.md).

| Зустріч | Уроки |
|---|---|
| 1 | Командний рядок: навігація · файли |
| 2 | Git: перший репозиторій · історія та виправлення помилок |
| 3 | GitHub: код у хмарі · гілки |
| 4 | Команда: конфлікти та Pull Request · екзамен |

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
npm run test:e2e      # повний урок: викладач і двоє студентів
npm run build:teacher # dist/master/Release Teacher.exe
npm run build:student # dist/slave/Release Student.exe
```

Якщо шлях до папки проєкту дуже довгий, пакувальник NSIS не знайде своїх файлів: перенеси проєкт ближче до кореня диска.

## Будова

- `master/`, `slave/` — дві програми Electron, зв'язок через WebSocket (TCP 47800), пошук уроку в мережі через UDP 47801.
- `shared/content/` — уроки: слайди, завдання, перевірки, домашні; `vary.js` — свої назви для кожного студента; `checks.js` — швидкі запитання.
- `shared/shell.js` — термінал і доступ до git, `shared/engine.js` — завдання, бали, збереження.

## Чужі матеріали

Git for Windows (GPL-2.0) і Git Credential Manager (MIT) входять у готові програми без змін: [git-for-windows/git](https://github.com/git-for-windows/git), [git-credential-manager](https://github.com/git-ecosystem/git-credential-manager). Шрифти Unbounded, Manrope і JetBrains Mono — SIL OFL 1.1, тексти ліцензій у `shared/ui/fonts/`. Логотип Git — Jason Long, CC BY 3.0. Логотипи GitHub та IT STEP Academy належать їхнім власникам.
