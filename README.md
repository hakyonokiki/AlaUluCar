# AlaUlu

Telegram Mini App для подработок в салонах Москвы. Мастер ищет смену по линии метро, станции и дате, открывает карточку салона и нажимает «Я выйду». Салон видит отклик, изучает профиль мастера и подтверждает его выход. После завершения подтверждённой смены обе стороны могут оценить друг друга и написать отзыв.

Next.js обслуживает интерфейс и API. Профили, фотографии, смены, отклики и отзывы хранятся в PostgreSQL. Время смены указывается по Москве. Оплату за смену мастер и салон согласуют напрямую.

## Запуск с PostgreSQL

Требуются Node.js 22.14+ и PostgreSQL. Скопируйте `.env.example` в `.env` и задайте `DATABASE_URL` и настройки Telegram.

```sh
npm ci
npm run db:migrate
npm run dev
```

Откройте локальное приложение на [порту 3000](http://localhost:3000). В браузере доступен просмотр смен. Для редактирования профиля, публикации и откликов откройте Mini App из Telegram.

Для локальной проверки production-сборки выполните `npm run build`, затем `npm run start`.

## Запуск в Docker Compose и Dokploy

1. Задайте `POSTGRES_PASSWORD`, `TELEGRAM_BOT_TOKEN` и `APP_ORIGIN` в Environment сервиса Compose. Для ссылки на бота из браузера задайте `TELEGRAM_BOT_USERNAME` без `@`.
2. Для существующей базы используйте тот же пароль и том `postgres`. Миграция создаёт таблицы AlaUlu рядом с прежними таблицами. Сделайте резервную копию базы перед обновлением.
3. В Dokploy привяжите домен к сервису `web`. В **Host** укажите только домен. **Path** и **Internal Path** установите в `/`, **Container Port** в `3000`. Оставьте **Strip Path** выключенным. Включите HTTPS и задеплойте Compose.
4. В `APP_ORIGIN` укажите origin приложения, например `https://alaulu.example.com`, без конечного слеша. Укажите этот же HTTPS-адрес в настройках Mini App или меню бота через BotFather. Там же можно изменить отображаемое имя бота на **AlaUlu**. [Документация Telegram](https://core.telegram.org/bots/webapps#launching-the-main-mini-app)

На ноутбуке те же переменные можно задать в `.env` и выполнить команду:

```sh
docker compose up --build -d
```

Compose запускает `web` и `db`. PostgreSQL использует именованный том `postgres` и доступен приложению по внутренней сети Compose. Веб-контейнер автоматически применяет миграции перед запуском Next.js.

### Как проверить том в Dokploy

Откройте сервис **Docker Compose** и проверьте, что он разворачивает `compose.yaml` именно из этого проекта. Том уже объявлен в файле. Docker создаёт его при первом деплое с именем вида `<проект>_postgres`. Хранилище профилей и фото находится в `db`, поэтому отдельный том для `web` не требуется. [Тома в Dokploy](https://docs.dokploy.com/docs/core/volume-backups)

```yaml
services:
  db:
    image: postgres:18
    volumes:
      - postgres:/var/lib/postgresql

volumes:
  postgres:
```

На сервере Dokploy найдите контейнер `db` вашего проекта и подставьте его имя вместо `ИМЯ_DB`.

```sh
docker ps --filter label=com.docker.compose.service=db --format '{{.Names}}'
docker inspect ИМЯ_DB --format '{{range .Mounts}}{{println .Type .Name .Destination}}{{end}}'
docker exec ИМЯ_DB psql -U alaulucar -d alaulucar -c 'SELECT count(*) FROM beauty_profiles;'
```

В выводе `docker inspect` должна быть строка вида `volume <проект>_postgres /var/lib/postgresql`. Это путь данных для образа `postgres:18`. При обновлениях используйте тот же Compose-проект и имя тома. Команда `docker compose down -v` удаляет том вместе с данными. [Документация Docker для PostgreSQL 18](https://docs.docker.com/guides/postgresql/immediate-setup-and-data-persistence/)

Том обеспечивает сохранность данных при замене контейнера. Если профиль зависает в момент сохранения, проверьте логи `web` и `db` в Dokploy сразу после повторной попытки. При ошибке «Недопустимый источник запроса» (`403`) сравните `APP_ORIGIN` в **Environment** с публичным адресом Mini App в BotFather. Схема, домен и порт должны совпадать. После изменения нажмите **Deploy**. В логах `web` запись `AlaUlu rejected POST origin` показывает ожидаемый и полученный origin. При `401` заново откройте Mini App через бота и проверьте его токен. Если запрос к `beauty_profiles` сообщает, что таблицы нет, проверьте запуск миграций в логах `web`. [Настройки Docker Compose в Dokploy](https://docs.dokploy.com/docs/core/docker-compose)

## Проверки

```sh
npm test
```

Для проверки миграций и полных сценариев с PostgreSQL задайте `TEST_DATABASE_URL` отдельной тестовой базы с правом создавать схемы. Тест создаёт временную схему с уникальным именем и удаляет её после завершения.

Справочник фильтра хранится в проекте и включает линии метро Москвы, МЦК и пять открытых станций Рублёво-Архангельской линии. [Официальная схема](https://t.mos.ru/metro/map), [открытие 17-й линии](https://transport.mos.ru/mostrans/all_news/131498), [графитовый цвет линии](https://mosmetro.ru/news/details/10521). Первоначальный список станций сверяли с [данными OpenStreetMap](https://www.openstreetmap.org/copyright) через [Moscow Metro Map](https://github.com/mangtronix/moscow_metro_p5).
