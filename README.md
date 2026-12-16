# ПътУвай

Уеб приложение за споделени пътувания в цяла България.

```
frontend/   Next.js (публичен service): само интерфейс
backend/    Python + FastAPI (private service): цялата бизнес логика
supabase/   SQL миграции: таблици, правила за достъп (RLS), Realtime, Storage
vercel.json двата service-а, binding BACKEND_URL и cron
```

Браузърът говори с FastAPI само през `frontend/src/app/api/backend/[...path]/route.ts`, което
добавя access token-а на Supabase. Реалното време (чат, известия, табло) идва директно от
Supabase Realtime. Всички записи минават през Python, който се свързва с Postgres.

Името на приложението се сменя в `frontend/src/config/app.ts` и `backend/app/core/config.py`,
основният цвят е в `frontend/src/app/globals.css` (`--primary`).

## Нужни инструменти

- Node.js 22 или по-нов
- Python 3.12 или по-нов

## 1. Supabase проект

1. В [supabase.com](https://supabase.com) → **New project**. Регион: **Frankfurt (eu-central-1)**.
   Запишете паролата на базата данни.
2. **SQL Editor**: пуснете поред файловете от `supabase/migrations/`
   (`…_init.sql`, `…_storage.sql`, `…_friends.sql`). Те създават таблиците, индексите, правилата
   за достъп, публикацията за Realtime и bucket-а `photos` за снимки.
   С [Supabase CLI](https://supabase.com/docs/guides/cli) вместо това: `npx supabase link`,
   после `npm run db:push` от корена.
3. **Project Settings → API Keys**: копирайте адреса на проекта, **publishable** ключа
   (`sb_publishable_…`, за фронтенда) и **secret** ключа (`sb_secret_…`, само за бекенда).
4. **Connect → Transaction pooler**: копирайте connection string-а (порт `6543`) и сложете
   паролата на базата в него. Това е `DATABASE_URL` на бекенда.

### Вход с имейл

**Authentication → Sign In / Providers → Email** е включен по подразбиране. Ако е включено
**Confirm email**, новите потребители влизат след линка в писмото.

Вграденият имейл сървър на Supabase праща само няколко писма на час. За реална употреба
настройте свой SMTP в **Authentication → Emails → SMTP Settings**.

### Вход с Google

1. В [Google Cloud Console](https://console.cloud.google.com) създайте проект и настройте
   **OAuth consent screen**.
2. **Credentials → Create credentials → OAuth client ID → Web application**.
3. В **Authorized redirect URIs** добавете `https://<project-ref>.supabase.co/auth/v1/callback`.
4. Копирайте Client ID и Client Secret в Supabase: **Authentication → Sign In / Providers → Google**.

### Адреси за пренасочване

**Authentication → URL Configuration**:

- **Site URL**: адресът на сайта;
- **Redirect URLs**: `http://localhost:3000/**` и домейна на сайта (`https://<домейн>/**`).

Без тях линковете от имейлите и входът с Google няма да върнат потребителя в сайта.

## 2. ArcGIS Location Platform (карта, търсене на адреси, маршрути)

Картата е [MapLibre GL JS](https://maplibre.org/) със стилове от Esri Basemap Styles Service v2
(по подразбиране `arcgis/imagery`: сателит с граници, пътища и имена на населени места).
Търсенето на адреси (Geocoding) и маршрутите (Routing) ги вика само бекендът.

1. Създайте акаунт в [ArcGIS Location Platform](https://location.arcgis.com/sign-up/).
2. В [developers.arcgis.com](https://developers.arcgis.com/) → **Content** → **New item** →
   **Developer credentials** → **API key credentials** създайте два ключа:

| Ключ | Права (privileges) | Ограничения | Къде |
| --- | --- | --- | --- |
| за браузъра | само **Basemaps** | **Referrer URLs**: `http://localhost:3000` и адреса на сайта | `NEXT_PUBLIC_ARCGIS_API_KEY` |
| за бекенда | **Geocoding (not stored)** и **Routing** | без Referrer | `ARCGIS_API_KEY` (само бекенд) |

Ключовете имат срок на валидност, който избирате при създаването. Запишете си кога изтичат.

Безплатно на месец (по ценоразписа на Esri към момента): 2 милиона плочки на картата,
20 000 геокодирания („not stored“) и 20 000 маршрута.

**Съхраняване на резултати.** Условията на Esri позволяват да пазите резултатите от
геокодиране само ако заявката е с `forStorage=true` („stored“ геокодиране, платено, без
безплатен лимит). По подразбиране (`ARCGIS_GEOCODE_FOR_STORAGE=false`) бекендът не кешира
резултатите от търсенето. Подсказките при писане (`suggest`) са безплатни; геокодиране се
харчи само при избор на място. Координатите на спирките на всяко пътуване обаче се записват в базата;
преди пускане проверете с Esri дали това изисква „stored“ геокодиране и при нужда задайте `true`.
Прегледайте и условията за кеширане на маршрутите (бекендът ги кешира 7 дни).

## 3. Променливи на средата

```bash
cp frontend/.env.example frontend/.env.local
cp backend/.env.example backend/.env
```

Попълнете ги със стойностите от стъпки 1 и 2. `CRON_SECRET` е произволен дълъг низ, напр.
`python -c "import secrets; print(secrets.token_urlsafe(32))"`.

Secret ключът и `DATABASE_URL` дават пълен достъп до данните: пазете ги само в
`backend/.env` и в настройките на Vercel.

## 4. Локално стартиране

Локалната разработка ползва проекта в облака. За изцяло локален Supabase са нужни
Docker и Supabase CLI (`npx supabase start`).

### Бекенд

```bash
cd backend
python -m venv .venv
.venv/Scripts/activate        # Linux/macOS: source .venv/bin/activate
pip install -U pip
pip install fastapi uvicorn "pydantic[email]" pydantic-settings "psycopg[binary]" psycopg-pool "pyjwt[crypto]" httpx shapely pyproj pygeohash polyline slowapi tzdata python-dotenv
pip install --group dev
uvicorn app.main:app --reload --port 8000
```

С [uv](https://docs.astral.sh/uv/) вместо горните редове: `uv sync`, после
`uv run uvicorn app.main:app --reload`.

### Фронтенд

```bash
cd frontend
npm install
npm run dev
```

Отворете http://localhost:3000.

### Като на Vercel (двата service-а на един адрес)

```bash
npm run dev      # от корена; пуска `vercel dev -L`
```

## 5. Тестови данни и админ

От папка `backend`:

```bash
python -m scripts.seed --yes            # 20 потребители, 60 пътувания с маршрути от ArcGIS Routing
python -m scripts.seed --yes --offline  # без ArcGIS ключ: прави линии (само за разработка)
python -m scripts.make_admin ime@example.com
```

`seed` създава акаунтите seed00@example.com … seed19@example.com в Supabase Auth и отпечатва
паролата им. Не го пускайте в production.

`make_admin` записва правото в `app_metadata` на потребителя (клиентът не може да го
промени). Потребителят трябва да излезе и да влезе отново. Панелът е на `/admin`.

## 6. Проверки и тестове

```bash
cd backend
ruff check . && mypy app scripts tests && pytest && pytest --postgres
```

```bash
cd frontend
npm run lint && npm run typecheck && npm test && npm run build
```

По подразбиране тестовете на бекенда ползват база в паметта (`backend/tests/fake_db.py`).
Тя проверява и че никоя заявка не излиза от отворена транзакция. Отделен тест сверява
колоните в `supabase/migrations` с Python моделите.

С истински Postgres (миграциите, транзакциите и правилата за достъп):

```bash
cd backend
pytest --postgres
```

Пуска временен Postgres чрез `pgserver` (dev зависимост, без Docker), добавя минимално копие
на обектите на Supabase (`tests/supabase_stubs.sql`: `auth.uid()`, ролите `anon` и
`authenticated`, `storage`) и пуска миграциите в нова база. Тогава всички тестове минават
срещу Postgres, а `tests/test_rls.py` проверява какво браузърът може да чете и пише.
Със зададен `TEST_DATABASE_URL` се ползва този сървър: създава се временна база и после се трие.
Не го насочвайте към Supabase проекта.

След промяна в API-то обновете TypeScript типовете:

```bash
cd backend && python -m scripts.export_openapi
cd ../frontend && npm run types
```

След промяна в модел добавете нов файл в `supabase/migrations/` с `alter table`.

## 7. Деплой на Vercel (един проект, два service-а)

1. Качете хранилището в GitHub и в Vercel изберете **Add New → Project**.
2. **Root Directory** остава коренът; **Framework Preset**: *Services*.
3. **Settings → Environment Variables**: добавете променливите от двата `.env.example` файла.
   Променливите са общи за проекта; всеки service чете само своите.
   `BACKEND_URL` **не** се задава: идва от binding-а във `vercel.json`.
   Задайте `NEXT_PUBLIC_SITE_URL` и `ALLOWED_ORIGINS` с адреса на сайта.
   Може и през интеграцията на Supabase във Vercel Marketplace, но проверете имената:
   приложението очаква точно тези от `.env.example`.
4. Деплойнете и добавете домейна в Supabase (**URL Configuration**) и в Referrer URLs на ключа за браузъра в ArcGIS.

Бекендът няма публичен rewrite, затова е private. Единственото изключение е
`/internal/cron/*`: Vercel Cron вика публичния адрес, а маршрутът е защитен с `CRON_SECRET`.

Services са в beta; вижте [документацията](https://vercel.com/docs/services).

### Cron Jobs

`vercel.json` пуска `/internal/cron/all` веднъж на ден, защото безплатният план не позволява
по-често. Задачите са идемпотентни. За навременни напомняния и изтичане на заявки изберете едно:

- **Vercel Pro**: сменете `schedule` на `*/15 * * * *`;
- **GitHub Actions** (`.github/workflows/cron.yml`): задайте repository variable `APP_URL` и
  secret `CRON_SECRET`.

Изтеклите заявки се освобождават и при отваряне на „Моите пътувания“.

Отделни задачи: `expire-bookings`, `reminders`, `complete-trips`, `review-invites`,
`publish-reviews`, `purge` (трие изтекъл кеш) на `/internal/cron/<име>`.

> **Важно:** безплатният Hobby план на Vercel не е за търговска употреба. Безплатният план на
> Supabase спира проекта след 7 дни без активност.

## Преди пускане в production

- Текстовете за „Общи условия“ и „Поверителност“ (`frontend/messages/bg.json`) са чернова и
  трябва да минат юридически преглед.
- Сменете `contactEmail` в `frontend/src/config/app.ts`.
- Настройте собствен SMTP за имейлите на Supabase Auth.
- Rate limiting със `slowapi` е в паметта на всяка инстанция. Лимитът за чат съобщения е общ
  (пази се в Postgres). За твърди лимити добавете Vercel Firewall правила.

## Оставено за следваща версия

Push известия, имейл известия, потвърждаване на телефон и онлайн плащане (Stripe).
Плащането сега е в брой или по договорка в колата.
