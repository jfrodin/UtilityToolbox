# Projektledaren

En svensk webbapp för att följa upp ASSA-projekt, importerad tid och manuella estimat per workorder. Next.js/React/TypeScript, Recharts, SheetJS och PostgreSQL. All appdata lagras på den dator där servern körs. Inga externa typsnitt, molntjänster eller UBW-anrop behövs vid användning.

## Prova lokalt

Kräver Node.js 22 LTS och npm (Node 20.9+ fungerar också med installerad Next-version).

```sh
npm ci
npm run dev
```

Öppna http://localhost:3000. Importera den riktiga `.xlsx`-filen i `exempel/`, inte filen som börjar med `~$`. Förhandsgranskningen visar vad som inkluderas och filtreras bort innan något sparas. Klicka sedan på ett projekt och en workorder för att ange estimat.

Utan `DATABASE_URL` använder utvecklingsläget PGlite, en lokal PostgreSQL-kompatibel databas i `data/dev-postgres`. Den överlever omstarter och är enbart till för att enkelt prova appen. Produktionsläget kräver PostgreSQL; det byter aldrig tyst till lokal lagring vid ett databasfel. Flytta inte PGlite-filerna till en PostgreSQL-volym. För övergången till servern: importera Excel igen och lägg in eventuella provestimat på servern.

## Så fungerar underlaget

- Endast huvudprojekt vars namn innehåller ordet **ASSA**, oberoende av versaler, inkluderas. SNPAC och fristående `ABLOY OY` exkluderas. Alla exkluderade projekt redovisas i förhandsgranskningen. Regeln finns i `src/lib/rules.ts`.
- Hierarkin är Main project → Project → Work order. ID:n, inklusive klient när Parameters-bladet innehåller den, används som nycklar. Estimat ligger i en separat tabell och överlever nya importer, namnändringar och att en workorder saknas i ett senare underlag.
- **Varje import är en komplett ögonblicksbild och ersätter aktivt tidunderlag.** Filer läggs inte ihop. Exportera hela den period ni vill följa upp, med samma urval och klient. Den här exporten saknar stabila ID:n för individuella tidtransaktioner, så sammanfogning skulle riskera dubbelräkning eller felaktig hantering av rättningar.
- Identiska filer ger ingen ny import när de redan är aktiva. Även identiska tidrader *inom* en fil bevaras eftersom de kan vara verkliga separata rapporteringar. Tidigare ögonblicksbilder sparas i databasen, men återställning via gränssnittet ingår inte ännu.
- Rapportens totalsumma räknas inte som en tidpost. Negativa korrigeringar tillåts. Felaktiga ASSA-rader stoppar hela importen; inga delimporter görs. Högst 10 MB och 49 998 tidrader.
- Datum- och personfilter påverkar rapporterade timmar och diagram. Budgetstatus jämför alltid workorderns **hela importerade utfall** med hela estimatet. Budgeten avser inte bara en viss persons tid. Workorders utan tidrader i urvalet visas inte när dessa filter används.
- Summerade estimat och ”Estimat − rapporterat” avser endast workorders som har estimat. Saknade estimat visas uttryckligen. Noll är ett giltigt estimat. Positiv tid mot noll klassas som över estimat.
- 80–100 % ger gul markering, över 100 % röd. Tröskeln beskriver budgetförbrukning, inte hur färdigt arbetet är. Inga prognoser om återstående arbete eller planerat veckoutfall hittas på.
- Underlaget är rapporten med godkända timmar, men filen har ingen statuskolumn att verifiera detta mot. Appen förlitar sig på att rätt UBW-rapport exporteras.

## Lokal server med Docker Compose

Kräver Docker Engine + Compose på Linux, eller Docker Desktop på Windows. Operativsystem och nätverksnamn väljs när serverdatorn är bestämd.

1. Kopiera projektet till servern. Kopiera `.env.example` till `.env`.
2. Sätt ett långt `POSTGRES_PASSWORD` med bokstäver/siffror och `APP_ORIGIN` till den exakta adress kollegorna ska använda, exempelvis `http://projektserver:3000`. Vid annan port ändras också `APP_PORT` och ursprungets port. Lösenord med URL-specialtecken behöver kodas i `DATABASE_URL`; exemplet undviker detta genom bokstäver/siffror.
3. Starta:

```sh
docker compose up -d --build
docker compose ps
```

Appen nås på port 3000. PostgreSQL exponeras inte på nätverket. Databasen sparas i den namngivna volymen `postgres-data`. Använd inte `docker compose down -v` eftersom det tar bort databasen.

Sätt servern till fast IP eller reservera en adress i DHCP och lägg ett internt DNS-namn för den. Tillåt appens port från ert interna nät i brandväggen. Servern måste vara på och får inte gå i viloläge. Aktivera Docker vid systemstart; containrarna använder `restart: unless-stopped`. På Windows behöver automatisk start av Docker Desktop planeras utifrån inloggning; för en obemannad server passar Linux med systemtjänst enklare.

Första versionen är en gemensam arbetsplats utan användarinloggning. Alla med nätverksåtkomst kan läsa data, importera och redigera estimat. Använd den därför på ett avgränsat betrott internt nät. Om individuell behörighet eller åtkomst utanför rummet behövs ska inloggning och HTTPS läggas till före den driftsättningen. `APP_ORIGIN` skyddar webbmutationer mot andra webbursprung, men är ingen inloggning.

### Backup och återläsning

Sätt `BACKUP_DIR` till en beständig plats som säkerhetskopieras till en **annan dator eller lagringsenhet**. Skapa backup:

```sh
docker compose --profile backup run --rm backup
```

Schemalägg kommandot dagligen med cron/systemd-timer på Linux eller Schemaläggaren på Windows. Ange projektmappen som arbetskatalog så att `.env` och Compose-filen hittas. Backupfilen innehåller importer, historiska tidrader och alla estimat. Kommandot är färdigt, men ingen schemaläggning skapas på den här utvecklingsdatorn.

Testa regelbundet att återläsa en backup till en **separat tom databas**. Exempel där `test-db` är en separat PostgreSQL-container/databas och `backup.dump` är en kopia av en backup:

```sh
docker exec -i test-db pg_restore -U projektledaren -d projektledaren --no-owner < backup.dump
```

Verifiera därefter importhistorik, timsummor och några estimat i en separat appinstans innan en faktisk återställning av driftmiljön. Backupfilens åtkomst ska begränsas eftersom den innehåller person- och projektdata. Rensa äldre backupfiler enligt er rutin.

### Uppdateringar

Varje push till `main` startar ett [bygge i GitHub Actions](https://github.com/jfrodin/knowit-utility-toolbox/actions/workflows/projektledaren.yml). Bygget kör Docker Compose med en tom testdatabas och kontrollerar att startsidan och databasen svarar.

Uppdateringen körs på jobbservern från samma katalog och med samma Compose-projektnamn som den befintliga installationen. Ta en backup och hämta filerna från den commit vars bygge gick igenom. Behåll serverns `.env` för att återanvända port, ursprung och databasinställningar. Kör sedan:

```sh
docker compose up -d --build --wait --wait-timeout 120
```

Compose återanvänder datavolymen för samma projektnamn. Kontrollera också startsidan från jobbnätet. `/api/health` kontrollerar både app och databas. Första versionen skapar sina tabeller automatiskt; kommande schemaändringar behöver versionshanterade migreringar.

## Förberett för UBW-API

`TimeSourceAdapter` i `src/lib/types.ts` är gränsen mellan en datakälla och appens gemensamma format. Excel-adaptern gör endast läsning, normalisering, validering och kundurval. Lagring och visualisering är oberoende av filformatet.

En framtida UBW-adapter ska använda samma klient-/projekt-/workorder-nycklar, verifiera godkännandestatus och leverera samma fält. API-adaptern behöver även hantera autentisering, sidindelning, ändrings-ID:n, borttagna poster och synkstatus. `source` lagras med varje import. Inga API-anrop, inloggningsuppgifter eller schemalagda UBW-jobb finns i första versionen.

## Verifiering

```sh
npm run test
npm run typecheck
npm run build
```

Webbläsartestet kör ett separat produktionsbygge på port 3100 och en isolerad databas i `data/browser-tests`, så att utvecklingens importer och estimat inte ändras:

```sh
npx playwright install chromium
npm run test:browser
```

Med lokalt installerad Chrome kan det även köras med `PLAYWRIGHT_CHANNEL=chrome npm run test:browser` (Linux/macOS). Testet omfattar verklig Excelimport, manuellt estimat, omladdning, återimport, filter, historik och mobil layout.

Tester täcker den riktiga exempelfilens ASSA-urval och timsumma, totalsummor, negativa rättningar, validering, snapshotbyte och beständiga estimat. För serverdrift bör Dockerbygge, LAN-åtkomst, automatisk start och backup/återläsning verifieras på den faktiska servern.
