# Platfòm radyo ak TV

Yon sèl sistèm pou chèn TV ak estasyon radyo pa ou, sou pwòp sèvè ou. Espas TV a ak espas radyo a separe.

## Sa w bezwen

| | Radyo sèlman | Radyo ak 1 chèn TV (720p + 480p) | Plizyè chèn TV oswa 1080p |
|---|---|---|---|
| Nwayo | 2 | 4 | 8 oswa plis |
| Memwa | 2 GB | 4 GB | 8 GB oswa plis |

Chif sa yo se yon estimasyon. Paj "Sante sèvè a" montre vrè itilizasyon an.

- Yon VPS oswa yon sèvè cloud ak Ubuntu 22.04 / 24.04 oswa Debian 12.
- Yon non domèn, tankou `live.egzanp.com`, ki montre sou adrès IP sèvè a (yon anrejistreman DNS tip A). San li, tout bagay mache sof kamera ak mikwo nan navigatè a, paske yo mande HTTPS.
- Bann pasant: chak moun k ap gade nan 720p pran anviwon 1,3 GB pa èdtan. Chak moun k ap koute nan 192 kbps pran anviwon 0,09 GB pa èdtan.

## Enstale depi GitHub

Depo a prive, kidonk GitHub ap mande non itilizatè ou ak yon *token* (GitHub, Settings, Developer settings, Fine-grained tokens, ak dwa "Contents: Read" sou depo sa a).

```
git clone https://github.com/hitprollc/platfom-radyo-tv platfom && cd platfom && sudo bash install.sh live.egzanp.com
```

Pou mete ajou pita: `git pull && sudo bash install.sh`

## Enstale depi yon fichye

1. Voye fichye a sou sèvè a: `scp platfom.tar.gz root@IP_SÈVÈ_A:`
2. Konekte: `ssh root@IP_SÈVÈ_A`
3. Lanse:

```
tar xzf platfom.tar.gz && cd platfom && sudo bash install.sh live.egzanp.com
```

Lè l fini, li montre adrès panel la ak yon **kòd enstalasyon**. Louvri panel la, mete kòd la, epi kreye kont ou.

Si founisè a gen yon pare-feu pa l (AWS, Google Cloud, Oracle, Hetzner...), louvri pò sa yo tou:

| Pò | Pou ki sa |
|---|---|
| 80, 443 TCP (443 UDP tou) | Panel, sit piblik, siyal yo |
| 1935 TCP | OBS ak lòt ankodè (RTMP) |
| 8100 rive 8119 TCP | DJ yo (BUTT, Mixxx) |
| 9000 rive 9019 UDP | SRT |
| 3478 TCP ak UDP, 49160 rive 49200 UDP | Envite a distans nan Estidyo videyo |

## Premye pa yo

1. **TV:** kreye yon chèn, ale nan Fichye videyo, trennen videyo ou yo. Chèn nan kòmanse pou kont li.
2. **Live:** paj Antre live bay sèvè a ak kle a pou OBS. Oswa itilize Estidyo videyo nan navigatè a. Bouton "Envite yon moun" bay yon lyen pou yon envite antre ak kamera li.
3. **Radyo:** kreye yon estasyon, mete mizik nan Medya. AutoDJ a kòmanse pou kont li.
4. **Soutit:** paj Soutit la, nan Videyo sou demann. Enstale yon modèl, epi sèvè a ekri soutit pou videyo yo ak live ki anrejistre yo. Korije yo anvan ou pibliye yo.
5. **Sou telefòn:** louvri panel la oswa sit la, epi chwazi "Add to Home Screen" nan navigatè a.
6. **Non ak koulè:** Administrasyon, Reglaj platfòm nan.

## Fonksyon ki sou sit piblik yo ak sou antèn

- **Retounen dèyè nan live la (TV):** 2 èdtan pa defo, jiska 4. Chwazi l nan Player ak widget. Chak èdtan pran anviwon 1,3 GB disk pou chak chèn nan 720p.
- **Banyè ak sponsò (TV):** nan Zouti. Yo parèt sou siyal la san koupe l.
- **Klip (TV):** nan Videyo sou demann. Laj, kare oswa vètikal, depi yon videyo oswa depi dènye minit siyal la.
- **Mesaj vwa koutè yo ak vòt (radyo):** nan Rapò. Mikwo a bezwen HTTPS, kidonk yon domèn.
- **Vwa ant chante (radyo):** nan Difizyon an dirèk. Anrejistre, epi chwazi egzakteman ant ki chante li pase.
- **Wou lè a (radyo):** nan Playlist. Li deside lòd chak èdtan, tankou 3 chante, 1 jingle, 1 piblisite.
- **Siyal ak jingle sou chante (radyo):** nan Playlist. Siyal lè a, mesaj byenveni, alèt silans, ak son ki jwe sou chante a san koupe l. Pou resevwa alèt yo sou telefòn, mete yon adrès Telegram oswa Discord nan Webhook ak API.
- **Radyo prive, player pou lòt sit, foto animatè yo (radyo):** nan Paj piblik ak Kont DJ. Lè ou limen modpas la, player ki sou lòt sit yo mande l tou.
- **Pawòl chante (radyo):** nan Medya, bouton Pawòl. Li aksepte tèks senp ak LRC, epi li pran pawòl ki deja nan fichye a.
- **Radyo sou YouTube ak Facebook:** nan Difizyon an dirèk. Videyo a itilize pwosesè a sèlman lè yon destinasyon limen.

- **Videyo sou demann sou yon sèvis S3 (TV):** nan Kopi sekou, limen "Videyo sou demann yo soti dirèkteman sou sèvis la". Moun yo gade yo dirèkteman sou STRG, Backblaze oswa yon lòt, san yo pa itilize rezo VPS la. Kopi VPS la fèt pou sa a efase; orijinal la rete, paske chèn nan ka bezwen l.

## Soutit otomatik

Motè a se [whisper.cpp](https://github.com/ggml-org/whisper.cpp). Li travay sou sèvè w la, san abònman, epi son an pa soti sou sèvè a. Li konprann kreyòl, franse, anglè ak panyòl, epi li ka tradui an anglè.

- Modèl "Lejè" bezwen anviwon 1,1 GB memwa lib, "Maksimòm" anviwon 2,8 GB. Memwa sa a anplis de sa chèn yo pran.
- Li travay youn apre lòt, ak priyorite ki pi ba a, pou live yo pa soufri. Yon videyo long ka pran plizyè èdtan sou yon ti sèvè.
- Kreyòl gen plis erè pase franse ak anglè. Se pou sa soutit yo rete kache jiskaske ou pibliye yo.
- Se pou videyo ak live ki anrejistre. Li pa ekri soutit pandan live la ap pase.
- Pwosesè Intel oswa AMD a dwe gen AVX2 (prèske tout sèvè ki soti apre 2015).

## Ekip la: moun ak wòl

- **Envite yon moun:** Itilizatè ak wòl, Envite yon moun. Chwazi yon wòl pou chak chèn, epi voye lyen an ba li. Lyen an bon 7 jou, yon sèl fwa, epi se moun nan ki chwazi modpas li.
- **Wòl:** 9 wòl tou pare (Administratè, Jesyonè, Animatè, Li sèlman, Jounalis, Teknisyen, Responsab piblisite, Moderatè chat, Kontab). Ou ka kopye youn oswa kreye pa ou, dwa pa dwa. Yon chanjman pran efè touswit.
- **Sekirite:** yon wòl ka mande koneksyon an 2 etap, yon aksè ka fini nan yon dat, epi ou ka dekonekte yon moun tout kote. Si li te an dirèk nan estidyo a, live la fèmen.
- **Istorik ekip la:** ki moun ki chanje kisa, ak valè ki te la anvan an. Li kenbe 1 an. Modpas ak kle pa janm ekri ladan l.
- Yon kle API pa janm gen plis dwa pase moun ki kreye l la.

## Pèsonalizasyon

- **Platfòm nan:** Administrasyon, Pèsonalizasyon (administratè sèlman). Logo, ikòn navigatè ak telefòn, 9 tèm plis orijinal la, koulè, lèt, lòd meni an, blòk tablodbò a, ak paj koneksyon an. Espas TV a ak espas radyo a gen chak pwòp tèm yo.
- **Chak sit piblik:** Aparans sit la (TV) oswa Aparans paj la (radyo). Foto kouvèti, "Sou nou", lyen rezo sosyal, lòd seksyon yo, pwòp koulè, ak opsyon player a.
- **Apèsi a** montre vrè paj la ak chanjman ou yo. Pèsonn lòt pa wè yo toutotan ou pa peze Pibliye. Bouyon an rete nan navigatè kote w ap travay la.
- **Remete:** "Remete orijinal la" retounen aparans ki soti ak platfòm nan, epi Vèsyon kenbe 10 dènye yo.
- **Meni m**, anba meni an: chak moun ka ranje meni ak tablodbò pa l san l pa chanje sa lòt moun wè.

## Lang

Panel la ak sit piblik yo egziste an kreyòl, franse, anglè ak panyòl.

- **Panel la:** chak moun chwazi lang pa l anba meni an oswa sou paj koneksyon an. Navigatè a sonje chwa a.
- **Sit yo:** vizitè yo gen yon ti chwa anlè paj la. Ou ka retire l.
- **Lang pa defo:** Pèsonalizasyon > Lang. "Swiv navigatè moun nan" pran lang telefòn oswa òdinatè moun nan. Yon chèn ka gen pwòp lang pa l nan Aparans sit la.
- **Player sou lòt sit:** chwazi lang lan nan Player ak widget, oswa ajoute `lang=fr` nan adrès la.
- Mesaj erè, istorik ekip la, jounal la ak fichye CSV yo swiv lang panel la. Non chèn, tit ak tèks ou ekri yo pa janm tradui.

Tèks yo ekri an kreyòl nan kòd la, epi tradiksyon yo nan `server/lang/*.json`. Lè ou ajoute yon tèks, mete tradiksyon li tou: `npm test` di w sa ki manke. Pou korije yon tradiksyon, chanje l nan fichye sa yo epi relanse sèvè a.

## API jesyon

Administrasyon, **API jesyon**. Tout sa panel la ka fè, yon app oswa yon lòt pwogram ka fè l tou, sou yon adrès ki pa janm chanje: `https://domèn-ou/api/v1`.

- **Kle yo:** chak kle gen pwòp dwa li, chèn li, dat li fini, IP ki ka sèvi avè l, ak kantite demann pa minit. Efase yon chèn, remete yon kopi ak jere kont mande yon dwa espesyal, "aksyon danjere".
- **Fonksyon yo:** chak fonksyon gen egzanp pou kopye (curl, JavaScript, PHP, Python) ak yon bouton Teste. `openapi.json` ale nan Postman.
- **Pa lo:** `POST /batch` fè jiska 100 aksyon nan yon sèl demann.
- **Evènman:** `/events` voye yo an dirèk (chèn tonbe, live kòmanse, disk plen, kopi echwe). Webhook yo eseye ankò si sit la pa reponn.
- **Tèminal:** `platfom chèn relanse tanbou-tv`, `platfom estati`, `platfom èd`. Enstalasyon an nan paj la.
- **Jounal:** ki kle ki fè kisa, kilè, depi ki IP. Li kenbe 30 jou.

Sèvi ak HTTPS (yon non domèn): san li, kle a pase klè sou rezo a.

## Mesaj ak alèt

Administrasyon, **Mesaj ak alèt**. Paj la montre etap yo pou chak kanal.

- **Telegram:** gratis, san non domèn. Kreye yon bòt kay @BotFather, mete kle a, epi eskane kòd QR la.
- **WhatsApp:** API ofisyèl Meta. Li mande yon kont Business, yon nimewo ak HTTPS, epi Meta fè peye kèk mesaj. Apre 24 èdtan san yon mesaj, li mande yon modèl Meta apwouve.
- **Discord, Slack, imèl (SMTP), SMS (Twilio):** alèt sèlman.
- **Kòmand sou Telegram ak WhatsApp:** `estati`, `relanse tanbou-tv`, `kanpe tanbou-tv`, `sote tanbou-fm`, `bann tanbou-tv tèks la`, `seve`, `kopi`, `silans 2`, `èd`. Yo mache an fransè, angle ak panyòl tou.
- **Sekirite:** chak telefòn konekte ak yon kont, epi li gen dwa kont sa a sèlman. Yon gwoup resevwa alèt men li pa bay kòmand. Tout kòmand ekri nan istorik ekip la.
- **Lè pou pa deranje:** yon chèn ki tonbe, yon disk plen, yon silans oswa yon kopi ki echwe pase kanmèm.

## App admin

Yon app pou jere platfòm nan sou telefòn ou, ak plizyè sèvè nan yon sèl app: chèn yo, sa k ap jwe, medya, playlist, odyans, alèt, sante sèvè a, kopi sekou ak ekip la.

- **Android**: `app/android/bati.sh` konstwi APK a (GitHub fè l poukont li nan aksyon "App Android").
- **Rejis ak estidyo**: chanje sous, kouch, volim, destinasyon, anrejistreman (TV); jingle, pale sou mizik la, demann (radyo).
- **Lòt telefòn kòm kamera**: yon kòd QR, anyen pou enstale (`/kamera/…`). Yo parèt nan Rejis la.
- **Live ki pa pèdi anyen**: telefòn nan kenbe moso ki pa t ka pati, epi sèvè a sove yon anrejistreman konplè.
- **Règ otomatik** (yo mache sou sèvè a), **mesaj ijans** sou plizyè chèn, **chat ekip la** ak vwa, **koupe videyo**, **kòmand vwa** (li bezwen yon modèl soutit enstale nan panel la).
- **Widget** sou ekran Android la, ak yon vèsyon **tablèt**.
- **iPhone ak òdinatè**: menm app la nan navigatè a, sou `/app`. Sou iPhone, "Ajoute sou ekran akèy la".

Konekte yon sèvè: nan panel la, Administrasyon, API jesyon, Kle yo, "Konekte app la", epi eskane kòd QR la. Oswa ekri adrès la (domèn oswa IP) ak yon kle API.

Sekirite: chak telefòn gen pwòp kle pa l, ou ka efase l nan panel la. Sou Android, kle yo chifre nan kòf telefòn nan, epi app la ka mande anprent ou. San non domèn, `install.sh` fè yon sètifika pou IP a: app la montre anprent li, epi li refize konekte si l janm chanje.

Alèt sou Android: "Touswit" (app la rete konekte) oswa "Chak 15 minit" (mwens batri). Yon bouton sou alèt la relanse chèn nan.

## Jere l

Lanse kòmand sa yo nan dosye `platfom` la.

- Gade jounal la: `docker compose logs -f app`
- Rekòmanse: `docker compose restart app`
- Mete ajou: dekonprese nouvo vèsyon an sou menm dosye a, epi `sudo bash install.sh`. Done yo pa touche.
- Chanje domèn: `sudo bash install.sh lòt.egzanp.com`
- Kopi sekou: panel la fè yon kopi reglaj yo chak jou sou sèvè a. Nan paj Kopi sekou, mete yon sèvis S3 (Backblaze B2, Cloudflare R2, Wasabi, AWS) pou kopi a ak tout fichye medya yo ale deyò sèvè a tou.
- Remonte sou yon nouvo sèvè: enstale platfòm nan, mete menm sèvis S3 la nan paj Kopi sekou, epi klike "Remete depi kopi deyò a". Reglaj, kont ak medya yo tounen.
- Yon moun pèdi telefòn li ak kòd 2 etap yo: yon administratè etenn li nan Itilizatè ak wòl. Si se sèl administratè a: `docker compose exec app node server/deetap.js imel@egzanp.com`

## Kijan li fèt

`server/` se sèvè Node la ak motè yo. `web/` se panel la ak sit piblik yo, san okenn etap konstriksyon. Li itilize lojisyèl lib: FFmpeg, Liquidsoap, Icecast, Nginx ak whisper.cpp. Done yo nan `data/platfom.db` (SQLite) ak `data/media`.

Tès: `npm ci && npm test` (Node 22.13 oswa pi nouvo).
