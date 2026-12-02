# Knowit Utility Toolbox

Gemensam kodbas för verktygen teamen använder i ASSA-arbetet.

| App | Katalog | Lokal port |
| --- | --- | --- |
| Projektledaren | [apps/projektledaren](apps/projektledaren) | 3000 |
| Planning Poker | [apps/planning-poker](apps/planning-poker) | 3002 med kommandot nedan |

Apparna har egna beroenden och byggflöden. De körs som separata webbappar i den här versionen.

## Kör lokalt

Använd Node.js 22.13 eller senare. Starta Projektledaren från repots rot.

```sh
cd apps/projektledaren
npm ci
npm run dev -- --hostname 127.0.0.1
```

Starta Planning Poker i en annan terminal från repots rot.

```sh
cd apps/planning-poker
npm ci
PORT=3002 npm run dev
```

I PowerShell sätts porten med `$env:PORT = '3002'` före `npm run dev`.

Projektledarens lokala databas och Excel-underlag ligger utanför Git. För de tester som använder tidrapporten behövs den lokala Excel-filen i `apps/projektledaren/exempel/`.

## Bygg och release

GitHub Actions bygger och testar båda apparna. [Projektledarens README](apps/projektledaren/README.md) beskriver Docker-driften. [Planning Pokers README](apps/planning-poker/README.md) beskriver Windows-paketet och versionstaggarna.
