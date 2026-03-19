# 💈 Barber Club — Application complète

Une seule commande pour tout démarrer. SQLite intégré, pas de serveur externe.

```
barber-club/
├── server.js           ← Serveur Express + Bot WhatsApp + API REST
├── package.json        ← Dépendances Node
├── barber.db           ← Base SQLite (créée automatiquement au 1er démarrage)
├── .wwebjs_auth/       ← Session WhatsApp (créée après le scan QR)
└── client/             ← App React
    ├── src/App.jsx
    ├── src/index.js
    ├── public/index.html
    └── package.json
```

---

## 🚀 Installation & Démarrage

### Prérequis
- **Node.js v18+** — https://nodejs.org
- **Google Chrome** (utilisé par le bot WhatsApp en arrière-plan)

### Étape 1 — Installer & compiler

```bash
# Installer les dépendances Node + compiler React
npm run setup
npm run build
```

### Étape 2 — Démarrer

```bash
npm start
```

Un **QR code** apparaît dans le terminal.

📱 Sur le téléphone du barbier, ouvrez **WhatsApp Business** :
> Paramètres → Appareils connectés → Connecter un appareil → Scanner

Quand vous voyez `✅ WhatsApp connecté — bot actif !`, tout est prêt.

🌐 Le site est accessible sur **http://localhost:3000**

---

## ⚙️ Configuration

Modifiez les variables d'environnement ou éditez directement `server.js` :

| Variable           | Défaut          | Description                          |
|--------------------|-----------------|--------------------------------------|
| `PORT`             | `3000`          | Port du serveur                      |
| `BARBER_NUMBER`    | `21612345678`   | Numéro WhatsApp du barbier (sans `+`)|
| `ADMIN_PASS`       | `barber2024`    | Mot de passe du dashboard admin      |
| `DB_PATH`          | `./barber.db`   | Chemin de la base SQLite             |

**Exemple avec variables d'env :**
```bash
BARBER_NUMBER=21655987654 ADMIN_PASS=monmotdepasse npm start
```

**Modifier les services et prix** — éditez le tableau `SERVICES` dans `server.js` :
```js
const SERVICES = [
  { id: 1, name: "Coupe Classique", price: 15, duration: 30, icon: "✂️" },
  ...
];
```
*(Faites la même modification dans `client/src/App.jsx`)*

---

## 🤖 Bot WhatsApp — Dialogue

```
Client  → (n'importe quel message)
Bot     → Menu des services numérotés (1-5)
Client  → 1
Bot     → Liste des 7 prochains jours
Client  → 2
Bot     → Créneaux libres du jour choisi
Client  → 4
Bot     → "Entrez votre nom complet"
Client  → Mohamed Ben Salah
Bot     → Récapitulatif complet → OUI / NON
Client  → OUI
Bot     → ✅ Confirmation au client
Bot     → 🔔 Notification immédiate au barbier
```

**Commandes spéciales :** `annuler` · `menu` · `retour` · `stop`

---

## 🔄 Anti-double booking

Toutes les sources partagent la **même base SQLite** :
- Réservation **web** → créneau bloqué pour WhatsApp + walk-in
- Réservation **WhatsApp** → créneau bloqué pour le site web + walk-in
- **Walk-in** enregistré par l'admin → bloqué partout immédiatement

SQLite gère la concurrence nativement. Pas de race condition.

---

## 🛡️ Base de données SQLite

La base `barber.db` est créée automatiquement. Pour la consulter :

```bash
# Installer sqlite3 si besoin : sudo apt install sqlite3
sqlite3 barber.db

# Voir toutes les réservations
SELECT * FROM bookings ORDER BY date, slot;

# Réservations d'aujourd'hui
SELECT name, slot, service_name, type FROM bookings
WHERE date = date('now') AND status != 'cancelled';

# Statistiques
SELECT type, status, COUNT(*) FROM bookings GROUP BY type, status;
```

---

## 📦 Déploiement VPS (Ubuntu)

```bash
# 1. Cloner / uploader le projet
scp -r barber-club/ user@votre-vps:~/

# 2. Sur le VPS
cd barber-club
npm run setup
npm run build

# 3. Démarrer avec PM2 (persistant après reboot)
npm install -g pm2
BARBER_NUMBER=21655987654 pm2 start server.js --name barber-club
pm2 startup    # activer au démarrage système
pm2 save

# 4. (Optionnel) Nginx comme reverse proxy sur le port 80
```

---

## ⚠️ Notes

- `whatsapp-web.js` est **non officiel**. La session est sauvegardée dans `.wwebjs_auth/` — pas besoin de rescanner le QR à chaque redémarrage.
- Pour un usage commercial intensif, migrer vers l'**API Meta Business officielle**.
- Le fichier `barber.db` contient toutes vos données — **faites des backups réguliers**.
