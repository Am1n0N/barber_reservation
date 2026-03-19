import { useState, useEffect, useCallback } from "react";

const API_URL = ""; // relative — works in dev (proxy) and production
const ADMIN_PASS = "barber2024";
const WHATSAPP = "21656107792";
const SHOP_NAME = "Barber Club";
const SHOP_LOCATION = "Tunis, Tunisie";

const SERVICES = [
  { id: 1, name: "Coupe Classique", desc: "Coupe soignée & stylée", price: 15, duration: 30, icon: "✂️" },
  { id: 2, name: "Coupe + Barbe", desc: "Coupe complète + taille de barbe", price: 25, duration: 45, icon: "🪒" },
  { id: 3, name: "Barbe Only", desc: "Rasage & contour précis", price: 12, duration: 25, icon: "🧔" },
  { id: 4, name: "Coupe Enfant", desc: "Pour les moins de 12 ans", price: 10, duration: 25, icon: "👦" },
  { id: 5, name: "Soin Premium", desc: "Masque + massage crânien", price: 35, duration: 60, icon: "💆" },
];

const generateSlots = () => {
  const slots = [];
  for (let h = 9; h < 19; h++) {
    for (let m of [0, 30]) {
      slots.push(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
    }
  }
  return slots;
};
const ALL_SLOTS = generateSlots();

const getTodayStr = () => new Date().toISOString().split("T")[0];
const formatDate = (d) =>
  new Date(d + "T00:00:00").toLocaleDateString("fr-FR", {
    weekday: "long", day: "numeric", month: "long",
  });

export default function BarberApp() {
  const [view, setView] = useState("home");
  const [step, setStep] = useState(1);
  const [bookings, setBookings] = useState([]);
  const [loadingStore, setLoadingStore] = useState(true);
  const [selectedService, setSelectedService] = useState(null);
  const [selectedDate, setSelectedDate] = useState(getTodayStr());
  const [selectedSlot, setSelectedSlot] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [confirmedBooking, setConfirmedBooking] = useState(null);
  const [adminAuthed, setAdminAuthed] = useState(false);
  const [adminPass, setAdminPass] = useState("");
  const [adminPassErr, setAdminPassErr] = useState(false);
  const [adminTab, setAdminTab] = useState("today");
  const [adminDate, setAdminDate] = useState(getTodayStr());
  const [wiService, setWiService] = useState(null);
  const [wiSlot, setWiSlot] = useState("");
  const [wiName, setWiName] = useState("");
  const [wiAdded, setWiAdded] = useState(false);
  const [waStatus, setWaStatus] = useState(false);
  const [stats, setStats] = useState(null);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/status`);
      if (res.ok) { const d = await res.json(); setWaStatus(d.whatsapp); }
    } catch {}
  }, []);

  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/stats`);
      if (res.ok) setStats(await res.json());
    } catch {}
  }, []);

  const fetchBookings = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/bookings`);
      if (res.ok) setBookings(await res.json());
    } catch {
      // Fallback localStorage si serveur non démarré
      try {
        const raw = localStorage.getItem("barbershop_bookings");
        if (raw) setBookings(JSON.parse(raw));
      } catch {}
    } finally {
      setLoadingStore(false);
    }
  }, []);

  useEffect(() => {
    fetchBookings();
    fetchStatus();
    fetchStats();
    const interval = setInterval(() => { fetchBookings(); fetchStatus(); fetchStats(); }, 15000);
    return () => clearInterval(interval);
  }, [fetchBookings, fetchStatus, fetchStats]);

  const postBooking = async (nb) => {
    try {
      const res = await fetch(`${API_URL}/api/bookings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(nb),
      });
      if (res.ok) { const data = await res.json(); return data.booking; }
    } catch {
      // Fallback localStorage
      const all = [...bookings, nb];
      setBookings(all);
      localStorage.setItem("barbershop_bookings", JSON.stringify(all));
    }
    return nb;
  };

  const patchBooking = async (id, update) => {
    try {
      await fetch(`${API_URL}/api/bookings/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(update),
      });
    } catch {}
    setBookings((prev) => prev.map((b) => (b.id === id ? { ...b, ...update } : b)));
  };

  const takenSlots = (date) =>
    bookings.filter((b) => b.date === date && b.status !== "cancelled").map((b) => b.slot);

  const dayBookings = (date) =>
    bookings.filter((b) => b.date === date).sort((a, b) => a.slot.localeCompare(b.slot));

  const makeBooking = async () => {
    const nb = {
      name: clientName,
      phone: clientPhone,
      service: selectedService,
      date: selectedDate,
      slot: selectedSlot,
      type: "online",
      status: "confirmed",
    };
    const saved = await postBooking(nb);
    await fetchBookings();
    setConfirmedBooking(saved);
    setView("confirmation");
  };

  const addWalkIn = async () => {
    if (!wiSlot || !wiService) return;
    const nb = {
      name: wiName || "Walk-in",
      phone: "-",
      service: wiService,
      date: adminDate,
      slot: wiSlot,
      type: "walkin",
      status: "confirmed",
    };
    await postBooking(nb);
    await fetchBookings();
    setWiSlot(""); setWiService(null); setWiName("");
    setWiAdded(true);
    setTimeout(() => setWiAdded(false), 3000);
  };

  const updateStatus = async (id, status) => {
    await patchBooking(id, { status });
  };

  const waLink = (b) => {
    const msg = encodeURIComponent(
      `✂️ *${SHOP_NAME}* — Réservation confirmée ✅\n\n` +
      `👤 *Nom:* ${b.name}\n` +
      `💈 *Service:* ${b.service.name}\n` +
      `📅 *Date:* ${formatDate(b.date)}\n` +
      `⏰ *Heure:* ${b.slot}\n` +
      `💰 *Prix:* ${b.service.price} TND *(espèces sur place)*\n\n` +
      `Merci pour votre confiance. À bientôt !`
    );
    return `https://wa.me/${WHATSAPP}?text=${msg}`;
  };

  const availableDates = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() + i);
    return d.toISOString().split("T")[0];
  });

  const css = `
    @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,600;0,700;1,400;1,600&family=DM+Sans:wght@300;400;500;600&display=swap');
    *{box-sizing:border-box;margin:0;padding:0;}
    :root{
      --gold:#8B6914;--gold-dim:rgba(139,105,20,0.08);--gold-glow:rgba(139,105,20,0.2);
      --gold-btn:#A07830;--gold-btn-end:#7A5C18;
      --bg:#FAF8F4;--bg2:#F2EFE8;--bg3:#EAE6DC;--bg4:#E0DAD0;
      --text:#1A1612;--muted:#8A8070;--border:#DDD8CE;
      --green:#2E7D58;--red:#C0392B;
    }
    body{background:var(--bg);font-family:'DM Sans',sans-serif;color:var(--text);}
    .serif{font-family:'Cormorant Garamond',serif;}
    .gold{color:var(--gold);}

    .nav{
      display:flex;justify-content:space-between;align-items:center;
      padding:18px 40px;border-bottom:1px solid var(--border);
      position:sticky;top:0;z-index:100;
      background:rgba(250,248,244,0.94);backdrop-filter:blur(12px);
    }
    @media(max-width:600px){.nav{padding:14px 20px;}}

    .btn-gold{
      background:linear-gradient(135deg,#A07830 0%,#7A5C18 100%);
      color:#FAF8F4;border:none;padding:13px 30px;
      font-family:'DM Sans',sans-serif;font-weight:600;
      letter-spacing:1.5px;text-transform:uppercase;font-size:0.82rem;
      cursor:pointer;transition:all 0.25s;
    }
    .btn-gold:hover:not(:disabled){transform:translateY(-2px);box-shadow:0 8px 28px var(--gold-glow);}
    .btn-gold:disabled{opacity:0.35;cursor:not-allowed;}

    .btn-outline{
      background:transparent;color:var(--gold);border:1px solid var(--gold);
      padding:12px 26px;font-family:'DM Sans',sans-serif;font-weight:400;
      letter-spacing:1px;cursor:pointer;transition:all 0.25s;font-size:0.82rem;
    }
    .btn-outline:hover{background:var(--gold-dim);}

    .btn-ghost{
      background:none;border:none;color:var(--muted);cursor:pointer;
      font-family:'DM Sans',sans-serif;font-size:0.82rem;letter-spacing:1px;
      transition:color 0.2s;
    }
    .btn-ghost:hover{color:var(--text);}

    input,select{
      background:var(--bg3);border:1px solid var(--border);color:var(--text);
      padding:12px 16px;font-family:'DM Sans',sans-serif;font-size:0.95rem;
      width:100%;outline:none;transition:border-color 0.2s;
    }
    input:focus,select:focus{border-color:var(--gold);}
    input::placeholder{color:#B0A898;}
    select option{background:var(--bg3);}

    .slot-btn{
      padding:9px 4px;border:1px solid var(--border);background:var(--bg3);
      color:var(--text);cursor:pointer;font-family:'DM Sans',sans-serif;
      font-size:0.85rem;transition:all 0.18s;
    }
    .slot-btn:hover:not(:disabled){border-color:var(--gold);color:var(--gold);}
    .slot-btn.sel{background:var(--gold);color:#080808;border-color:var(--gold);font-weight:600;}
    .slot-btn:disabled{opacity:0.25;cursor:not-allowed;text-decoration:line-through;}

    .svc-card{
      border:1px solid var(--border);padding:20px 22px;cursor:pointer;
      transition:all 0.25s;background:var(--bg2);display:flex;
      justify-content:space-between;align-items:center;gap:16px;
    }
    .svc-card:hover{border-color:#3A3A3A;background:var(--bg3);}
    .svc-card.sel{border-color:var(--gold);background:var(--gold-dim);}

    .badge{font-size:0.7rem;padding:3px 9px;font-weight:700;letter-spacing:1px;text-transform:uppercase;}
    .badge-online{background:rgba(76,175,130,0.15);color:var(--green);}
    .badge-walkin{background:var(--gold-dim);color:var(--gold);}
    .badge-whatsapp{background:rgba(37,211,102,0.12);color:#128C7E;}
    .badge-done{background:rgba(80,80,80,0.2);color:#555;}
    .badge-cancelled{background:rgba(224,85,85,0.12);color:var(--red);}

    .tab-btn{
      padding:10px 20px;background:transparent;border:none;color:#555;
      cursor:pointer;font-family:'DM Sans',sans-serif;font-size:0.88rem;
      border-bottom:2px solid transparent;transition:all 0.2s;
    }
    .tab-btn.active{color:var(--gold);border-bottom-color:var(--gold);}

    .date-btn{
      padding:9px 12px;border:1px solid var(--border);background:var(--bg3);
      color:#888;cursor:pointer;font-family:'DM Sans',sans-serif;font-size:0.78rem;
      transition:all 0.18s;white-space:nowrap;letter-spacing:0.5px;
    }
    .date-btn:hover{border-color:#3A3A3A;color:var(--text);}
    .date-btn.sel{border-color:var(--gold);color:var(--gold);background:var(--gold-dim);}

    .stat-card{background:var(--bg2);border:1px solid var(--border);padding:20px;text-align:center;}
    .tl-row{
      display:flex;gap:12px;align-items:center;padding:11px 16px;
      background:var(--bg2);border:1px solid var(--border);min-height:50px;
      transition:background 0.2s;
    }
    .tl-row.occupied{background:var(--bg3);border-color:#2A2A2A;}
    .tl-row.done-row{opacity:0.45;}

    .hr{border:none;border-top:1px solid var(--border);margin:24px 0;}

    @keyframes fadeUp{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:translateY(0)}}
    .anim{animation:fadeUp 0.45s ease forwards;}
    @keyframes spin{to{transform:rotate(360deg)}}
    @keyframes goldPulse{0%,100%{opacity:1}50%{opacity:0.65}}
    .scissor-anim{animation:goldPulse 2.5s ease infinite;}

    .hero-grid{
      position:absolute;top:0;left:0;right:0;bottom:0;
      background-image:
        linear-gradient(rgba(139,105,20,0.06) 1px,transparent 1px),
        linear-gradient(90deg,rgba(139,105,20,0.06) 1px,transparent 1px);
      background-size:60px 60px;pointer-events:none;
    }

    .success-toast{
      position:fixed;bottom:24px;right:24px;
      background:var(--green);color:white;padding:12px 20px;
      font-weight:600;font-size:0.85rem;letter-spacing:0.5px;z-index:999;
      animation:fadeUp 0.3s ease;box-shadow:0 4px 20px rgba(46,125,88,0.25);
    }

    @media(max-width:600px){
      .hide-mobile{display:none!important;}
      .nav{padding:14px 20px;}
    }
  `;

  if (loadingStore) return (
    <div style={{ background: "#FAF8F4", height: "100vh", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'Cormorant Garamond', serif", color: "#8B6914", fontSize: "1.6rem", letterSpacing: "3px" }}>
      <style>{css}</style>
      ✦ Chargement...
    </div>
  );

  return (
    <div style={{ background: "var(--bg)", minHeight: "100vh", color: "var(--text)" }}>
      <style>{css}</style>

      {wiAdded && <div className="success-toast">✓ Walk-in enregistré avec succès</div>}

      {/* NAV */}
      <nav className="nav">
        <div onClick={() => setView("home")} style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: "10px" }}>
          <span className="gold" style={{ fontSize: "1.1rem" }}>✦</span>
          <span style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "1.35rem", fontWeight: 600, letterSpacing: "2px" }}>
            {SHOP_NAME}
          </span>
        </div>
        <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
          <button className="btn-outline" onClick={() => { setView("booking"); setStep(1); }}>
            Réserver
          </button>
          <button className="btn-ghost" onClick={() => setView(adminAuthed ? "admin" : "admin-login")}>
            ADMIN
          </button>
        </div>
      </nav>

      {/* ─── HOME ─── */}
      {view === "home" && (
        <div className="anim">
          {/* Hero */}
          <div style={{ minHeight: "88vh", display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "40px 24px", background: "radial-gradient(ellipse 80% 60% at 50% 50%, #EDE4D0 0%, #FAF8F4 70%)", position: "relative", overflow: "hidden" }}>
            <div className="hero-grid" />
            <div style={{ position: "relative", zIndex: 1, maxWidth: "640px" }}>
              <div className="scissor-anim" style={{ fontSize: "2.8rem", marginBottom: "24px" }}>✂️</div>
              <p style={{ color: "var(--gold)", letterSpacing: "6px", fontSize: "0.7rem", textTransform: "uppercase", marginBottom: "18px", fontWeight: 500 }}>
                {SHOP_LOCATION} — Depuis 2010
              </p>
              <h1 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "clamp(3rem, 8vw, 5.5rem)", fontWeight: 700, lineHeight: 1.05, marginBottom: "20px" }}>
                L'Art du<br />
                <span style={{ color: "var(--gold)", fontStyle: "italic" }}>Barbier</span>
              </h1>
              <p style={{ color: "#7A7060", fontSize: "1rem", lineHeight: 1.8, marginBottom: "44px" }}>
                Réservez votre créneau en ligne, en quelques secondes.<br />
                <span style={{ color: "#B0A898" }}>Paiement en espèces sur place.</span>
              </p>
              <div style={{ display: "flex", gap: "16px", justifyContent: "center", flexWrap: "wrap" }}>
                <button className="btn-gold" onClick={() => { setView("booking"); setStep(1); }}>
                  Réserver Maintenant
                </button>
                <a href={`https://wa.me/${WHATSAPP}`} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>
                  <button className="btn-outline">📱 WhatsApp</button>
                </a>
              </div>
            </div>
          </div>

          {/* Services */}
          <div style={{ padding: "90px 40px", maxWidth: "1100px", margin: "0 auto" }}>
            <div style={{ textAlign: "center", marginBottom: "60px" }}>
              <p style={{ color: "var(--gold)", letterSpacing: "5px", fontSize: "0.7rem", textTransform: "uppercase", marginBottom: "12px", fontWeight: 500 }}>
                Nos Prestations
              </p>
              <h2 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "2.8rem", fontWeight: 600 }}>
                Services & Tarifs
              </h2>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1px", background: "var(--border)" }}>
              {SERVICES.map((s) => (
                <div key={s.id} style={{ background: "var(--bg)", padding: "40px 28px", textAlign: "center" }}>
                  <div style={{ fontSize: "2rem", marginBottom: "16px" }}>{s.icon}</div>
                  <h3 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "1.25rem", marginBottom: "8px", fontWeight: 600 }}>{s.name}</h3>
                  <p style={{ color: "var(--muted)", fontSize: "0.82rem", marginBottom: "24px", lineHeight: 1.7 }}>{s.desc}</p>
                  <div style={{ color: "var(--gold)", fontSize: "1.7rem", fontFamily: "'Cormorant Garamond', serif", fontWeight: 700 }}>
                    {s.price} <span style={{ fontSize: "1rem", fontWeight: 400 }}>TND</span>
                  </div>
                  <div style={{ color: "#C0B8A8", fontSize: "0.75rem", marginTop: "6px" }}>~ {s.duration} min</div>
                </div>
              ))}
            </div>
            <div style={{ textAlign: "center", marginTop: "52px" }}>
              <button className="btn-gold" onClick={() => { setView("booking"); setStep(1); }}>
                Prendre Rendez-vous
              </button>
            </div>
          </div>

          {/* Info bar */}
          <div style={{ background: "var(--bg2)", borderTop: "1px solid var(--border)", padding: "44px 40px", display: "flex", justifyContent: "center", gap: "64px", flexWrap: "wrap", textAlign: "center" }}>
            {[
              { label: "Horaires", val: "9h00 – 19h00" },
              { label: "Jours ouvrés", val: "Lun – Sam" },
              { label: "Paiement", val: "Espèces uniquement" },
              { label: "WhatsApp", val: `+${WHATSAPP.slice(0, 3)} ${WHATSAPP.slice(3)}` },
            ].map((i) => (
              <div key={i.label}>
                <div style={{ color: "#B0A898", fontSize: "0.7rem", letterSpacing: "3px", textTransform: "uppercase", marginBottom: "8px", fontWeight: 500 }}>{i.label}</div>
                <div style={{ color: "var(--text)", fontSize: "0.95rem", fontWeight: 500 }}>{i.val}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ─── BOOKING FLOW ─── */}
      {view === "booking" && (
        <div style={{ maxWidth: "700px", margin: "0 auto", padding: "60px 24px 80px" }} className="anim">
          {/* Progress */}
          <div style={{ display: "flex", alignItems: "center", gap: "0", marginBottom: "52px" }}>
            {[1, 2, 3].map((s, idx) => (
              <div key={s} style={{ display: "flex", alignItems: "center", flex: s < 3 ? 1 : "none" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <div style={{ width: 30, height: 30, borderRadius: "50%", background: step >= s ? "var(--gold)" : "var(--bg3)", color: step >= s ? "#080808" : "#444", border: step >= s ? "none" : "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "0.8rem", fontWeight: 700, flexShrink: 0, transition: "all 0.3s" }}>
                    {step > s ? "✓" : s}
                  </div>
                  <span className="hide-mobile" style={{ color: step >= s ? "var(--gold)" : "#333", fontSize: "0.75rem", letterSpacing: "1.5px", textTransform: "uppercase", whiteSpace: "nowrap", transition: "color 0.3s" }}>
                    {["Service", "Créneau", "Coordonnées"][s - 1]}
                  </span>
                </div>
                {s < 3 && <div style={{ flex: 1, height: 1, background: step > s ? "var(--gold)" : "var(--border)", margin: "0 12px", transition: "background 0.3s" }} />}
              </div>
            ))}
          </div>

          {/* Step 1: Service */}
          {step === 1 && (
            <div className="anim">
              <h2 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "2.2rem", marginBottom: "6px", fontWeight: 600 }}>Choisissez un service</h2>
              <p style={{ color: "var(--muted)", marginBottom: "32px", fontSize: "0.9rem" }}>Sélectionnez la prestation souhaitée</p>
              <div style={{ display: "grid", gap: "10px" }}>
                {SERVICES.map((s) => (
                  <div key={s.id} className={`svc-card ${selectedService?.id === s.id ? "sel" : ""}`} onClick={() => setSelectedService(s)}>
                    <div style={{ display: "flex", gap: "18px", alignItems: "center" }}>
                      <span style={{ fontSize: "1.6rem" }}>{s.icon}</span>
                      <div>
                        <div style={{ fontWeight: 500, marginBottom: "2px", fontSize: "0.95rem" }}>{s.name}</div>
                        <div style={{ color: "var(--muted)", fontSize: "0.8rem" }}>{s.desc} · {s.duration} min</div>
                      </div>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "4px", flexShrink: 0 }}>
                      <div style={{ color: "var(--gold)", fontFamily: "'Cormorant Garamond', serif", fontSize: "1.4rem", fontWeight: 700 }}>{s.price} TND</div>
                      {selectedService?.id === s.id && <div style={{ color: "var(--gold)", fontSize: "0.75rem" }}>✓ Sélectionné</div>}
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ marginTop: "32px", display: "flex", justifyContent: "flex-end" }}>
                <button className="btn-gold" disabled={!selectedService} onClick={() => setStep(2)}>Suivant →</button>
              </div>
            </div>
          )}

          {/* Step 2: Date & Slot */}
          {step === 2 && (
            <div className="anim">
              <h2 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "2.2rem", marginBottom: "6px", fontWeight: 600 }}>Choisissez un créneau</h2>
              <p style={{ color: "var(--muted)", marginBottom: "32px", fontSize: "0.9rem" }}>Disponibilités mises à jour en temps réel</p>

              <div style={{ marginBottom: "28px" }}>
                <label style={{ color: "#444", fontSize: "0.72rem", letterSpacing: "2.5px", textTransform: "uppercase", display: "block", marginBottom: "12px", fontWeight: 500 }}>Date</label>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  {availableDates.map((d) => (
                    <button key={d} className={`date-btn ${selectedDate === d ? "sel" : ""}`} onClick={() => { setSelectedDate(d); setSelectedSlot(""); }}>
                      {new Date(d + "T00:00:00").toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" })}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ marginBottom: "32px" }}>
                <label style={{ color: "#444", fontSize: "0.72rem", letterSpacing: "2.5px", textTransform: "uppercase", display: "block", marginBottom: "14px", fontWeight: 500 }}>
                  Heure · <span style={{ color: "var(--gold)", textTransform: "none", letterSpacing: "0" }}>{formatDate(selectedDate)}</span>
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: "6px" }}>
                  {ALL_SLOTS.map((slot) => {
                    const taken = takenSlots(selectedDate).includes(slot);
                    return (
                      <button key={slot} className={`slot-btn ${selectedSlot === slot ? "sel" : ""}`} disabled={taken} onClick={() => setSelectedSlot(slot)}>
                        {slot}
                      </button>
                    );
                  })}
                </div>
                <div style={{ display: "flex", gap: "20px", marginTop: "14px", flexWrap: "wrap" }}>
                  {[["var(--bg3)", "var(--border)", "Disponible"], ["var(--gold)", "var(--gold)", "Sélectionné"], ["var(--bg3)", "var(--border)", "Occupé (barré)"]].map(([bg, brd, lbl], i) => (
                    <div key={lbl} style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                      <div style={{ width: 10, height: 10, background: bg, border: `1px solid ${brd}`, opacity: i === 2 ? 0.25 : 1 }} />
                      <span style={{ color: "#9A9080", fontSize: "0.72rem" }}>{lbl}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <button className="btn-outline" onClick={() => setStep(1)}>← Retour</button>
                <button className="btn-gold" disabled={!selectedSlot} onClick={() => setStep(3)}>Suivant →</button>
              </div>
            </div>
          )}

          {/* Step 3: Info */}
          {step === 3 && (
            <div className="anim">
              <h2 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "2.2rem", marginBottom: "6px", fontWeight: 600 }}>Vos coordonnées</h2>
              <p style={{ color: "var(--muted)", marginBottom: "32px", fontSize: "0.9rem" }}>Paiement en espèces uniquement sur place</p>

              {/* Summary card */}
              <div style={{ background: "var(--bg3)", border: "1px solid var(--border)", padding: "22px", marginBottom: "32px" }}>
                <div style={{ color: "#3A3A3A", fontSize: "0.7rem", letterSpacing: "3px", textTransform: "uppercase", marginBottom: "16px", fontWeight: 500 }}>Récapitulatif</div>
                {[["Service", selectedService?.name], ["Date", formatDate(selectedDate)], ["Heure", selectedSlot]].map(([k, v]) => (
                  <div key={k} style={{ display: "flex", justifyContent: "space-between", marginBottom: "10px", fontSize: "0.9rem" }}>
                    <span style={{ color: "var(--muted)" }}>{k}</span><span>{v}</span>
                  </div>
                ))}
                <div style={{ height: 1, background: "var(--border)", margin: "14px 0" }} />
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "var(--muted)", fontSize: "0.9rem" }}>Total à payer</span>
                  <span style={{ color: "var(--gold)", fontFamily: "'Cormorant Garamond', serif", fontSize: "1.4rem", fontWeight: 700 }}>{selectedService?.price} TND</span>
                </div>
              </div>

              <div style={{ display: "grid", gap: "16px", marginBottom: "32px" }}>
                <div>
                  <label style={{ color: "#444", fontSize: "0.72rem", letterSpacing: "2.5px", textTransform: "uppercase", display: "block", marginBottom: "8px", fontWeight: 500 }}>Nom complet *</label>
                  <input value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Votre nom et prénom" />
                </div>
                <div>
                  <label style={{ color: "#444", fontSize: "0.72rem", letterSpacing: "2.5px", textTransform: "uppercase", display: "block", marginBottom: "8px", fontWeight: 500 }}>Téléphone *</label>
                  <input value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} placeholder="+216 XX XXX XXX" type="tel" />
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <button className="btn-outline" onClick={() => setStep(2)}>← Retour</button>
                <button className="btn-gold" disabled={!clientName || !clientPhone} onClick={makeBooking}>
                  Confirmer la Réservation ✓
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─── CONFIRMATION ─── */}
      {view === "confirmation" && confirmedBooking && (
        <div style={{ maxWidth: "560px", margin: "0 auto", padding: "80px 24px", textAlign: "center" }} className="anim">
          <div style={{ fontSize: "3.5rem", marginBottom: "20px" }}>✅</div>
          <h2 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "2.5rem", marginBottom: "8px", fontWeight: 600 }}>Réservation Confirmée</h2>
          <p style={{ color: "var(--muted)", marginBottom: "44px" }}>Nous vous attendons avec plaisir !</p>

          <div style={{ background: "var(--bg2)", border: "1px solid var(--border)", padding: "28px", textAlign: "left", marginBottom: "28px" }}>
            {[
              ["Client", confirmedBooking.name],
              ["Téléphone", confirmedBooking.phone],
              ["Service", confirmedBooking.service.name],
              ["Date", formatDate(confirmedBooking.date)],
              ["Heure", confirmedBooking.slot],
              ["Prix", `${confirmedBooking.service.price} TND`],
            ].map(([k, v]) => (
              <div key={k} style={{ display: "flex", justifyContent: "space-between", marginBottom: "12px", fontSize: "0.9rem" }}>
                <span style={{ color: "var(--muted)" }}>{k}</span>
                <span style={{ color: k === "Prix" ? "var(--gold)" : "var(--text)", fontWeight: k === "Prix" ? 700 : 400 }}>{v}</span>
              </div>
            ))}
            <div style={{ marginTop: "12px", padding: "12px", background: "rgba(139,105,20,0.06)", border: "1px solid rgba(139,105,20,0.15)", fontSize: "0.82rem", color: "#8A7860", lineHeight: 1.6 }}>
              💡 Paiement en espèces sur place. Merci d'arriver 5 minutes avant votre créneau.
            </div>
          </div>

          <a href={waLink(confirmedBooking)} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none", display: "block", marginBottom: "12px" }}>
            <button style={{ background: "#25D366", color: "white", border: "none", padding: "16px 20px", fontFamily: "'DM Sans', sans-serif", fontWeight: 600, letterSpacing: "0.5px", cursor: "pointer", width: "100%", fontSize: "0.95rem", display: "flex", alignItems: "center", justifyContent: "center", gap: "10px" }}>
              <span style={{ fontSize: "1.1rem" }}>📱</span> Recevoir la confirmation sur WhatsApp
            </button>
          </a>

          <button className="btn-outline" style={{ width: "100%" }} onClick={() => { setView("home"); setStep(1); setClientName(""); setClientPhone(""); setSelectedService(null); setSelectedSlot(""); }}>
            Retour à l'accueil
          </button>
        </div>
      )}

      {/* ─── ADMIN LOGIN ─── */}
      {view === "admin-login" && (
        <div style={{ maxWidth: "380px", margin: "0 auto", padding: "100px 24px" }} className="anim">
          <div style={{ textAlign: "center", marginBottom: "44px" }}>
            <div style={{ fontSize: "2rem", marginBottom: "12px" }}>🔐</div>
            <h2 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "2rem", marginBottom: "6px", fontWeight: 600 }}>Espace Admin</h2>
            <p style={{ color: "var(--muted)", fontSize: "0.85rem" }}>Réservé au gérant du salon</p>
          </div>
          <div style={{ marginBottom: "14px" }}>
            <input type="password" value={adminPass} onChange={(e) => { setAdminPass(e.target.value); setAdminPassErr(false); }} placeholder="Mot de passe" onKeyDown={(e) => { if (e.key === "Enter") { if (adminPass === ADMIN_PASS) { setAdminAuthed(true); setView("admin"); } else setAdminPassErr(true); } }} style={{ borderColor: adminPassErr ? "var(--red)" : undefined }} />
            {adminPassErr && <p style={{ color: "var(--red)", fontSize: "0.8rem", marginTop: "6px" }}>Mot de passe incorrect</p>}
          </div>
          <button className="btn-gold" style={{ width: "100%" }} onClick={() => { if (adminPass === ADMIN_PASS) { setAdminAuthed(true); setView("admin"); } else setAdminPassErr(true); }}>
            Se connecter
          </button>
          <p style={{ color: "#C8C0B0", fontSize: "0.72rem", textAlign: "center", marginTop: "20px" }}>
            Demo password: barber2024
          </p>
        </div>
      )}

      {/* ─── ADMIN DASHBOARD ─── */}
      {view === "admin" && adminAuthed && (
        <div style={{ maxWidth: "960px", margin: "0 auto", padding: "40px 24px 80px" }} className="anim">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "36px" }}>
            <div>
              <h2 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "1.9rem", fontWeight: 600 }}>
                Dashboard <span className="gold">Barbier</span>
              </h2>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "4px" }}>
                <div style={{ width: 7, height: 7, borderRadius: "50%", background: waStatus ? "var(--green)" : "#C0B8A8", boxShadow: waStatus ? "0 0 6px var(--green)" : "none", transition: "all 0.4s" }} />
                <span style={{ color: "var(--muted)", fontSize: "0.75rem" }}>
                  WhatsApp {waStatus ? "connecté — bot actif" : "déconnecté"} · synchro en direct
                </span>
              </div>
            </div>
            <button className="btn-ghost" onClick={() => { setAdminAuthed(false); setAdminPass(""); setView("home"); }}>
              Déconnexion →
            </button>
          </div>

          {/* Stats */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "10px", marginBottom: "36px" }}>
            {[
              { label: "Aujourd'hui", val: dayBookings(getTodayStr()).filter((b) => b.status !== "cancelled").length },
              { label: "En ligne", val: bookings.filter((b) => b.type === "online" && b.status !== "cancelled").length },
              { label: "📱 WhatsApp", val: bookings.filter((b) => b.type === "whatsapp" && b.status !== "cancelled").length },
              { label: "Walk-ins", val: bookings.filter((b) => b.type === "walkin" && b.status !== "cancelled").length },
              { label: "Terminés", val: bookings.filter((b) => b.status === "done").length },
            ].map((s) => (
              <div key={s.label} className="stat-card">
                <div style={{ color: "var(--gold)", fontFamily: "'Cormorant Garamond', serif", fontSize: "2.2rem", fontWeight: 700 }}>{s.val}</div>
                <div style={{ color: "#B0A898", fontSize: "0.75rem", marginTop: "4px", letterSpacing: "1px" }}>{s.label}</div>
              </div>
            ))}
          </div>

          {/* Tabs */}
          <div style={{ borderBottom: "1px solid var(--border)", marginBottom: "32px" }}>
            {[["today", "📅 Aujourd'hui"], ["all", "📋 Toutes"], ["walkin", "➕ Walk-in"], ["stats", "📊 Statistiques"]].map(([t, label]) => (
              <button key={t} className={`tab-btn ${adminTab === t ? "active" : ""}`} onClick={() => { setAdminTab(t); if (t === "stats") fetchStats(); }}>
                {label}
              </button>
            ))}
          </div>

          {/* TODAY tab */}
          {adminTab === "today" && (
            <div>
              <div style={{ display: "flex", gap: "12px", alignItems: "center", marginBottom: "20px", flexWrap: "wrap" }}>
                <input type="date" value={adminDate} onChange={(e) => setAdminDate(e.target.value)} style={{ width: "auto", flex: "none" }} />
                <span style={{ color: "var(--muted)", fontSize: "0.85rem" }}>
                  {dayBookings(adminDate).filter((b) => b.status !== "cancelled").length} réservation(s) active(s) ce jour
                </span>
              </div>
              <div style={{ display: "grid", gap: "6px" }}>
                {ALL_SLOTS.map((slot) => {
                  const booking = dayBookings(adminDate).find((b) => b.slot === slot && b.status !== "cancelled");
                  const isDone = booking?.status === "done";
                  return (
                    <div key={slot} className={`tl-row ${booking ? "occupied" : ""} ${isDone ? "done-row" : ""}`}>
                      <div style={{ color: "var(--gold)", fontWeight: 600, fontSize: "0.88rem", width: "52px", flexShrink: 0 }}>{slot}</div>
                      {booking ? (
                        <>
                          <span className={`badge ${booking.type === "walkin" ? "badge-walkin" : booking.type === "whatsapp" ? "badge-whatsapp" : isDone ? "badge-done" : "badge-online"}`}>
                            {isDone ? "TERMINÉ" : booking.type === "walkin" ? "WALK-IN" : booking.type === "whatsapp" ? "📱 WHATSAPP" : "EN LIGNE"}
                          </span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <span style={{ fontWeight: 500, fontSize: "0.9rem" }}>{booking.name}</span>
                            <span style={{ color: "var(--muted)", fontSize: "0.8rem", marginLeft: "10px" }}>{booking.service?.name}</span>
                            {booking.phone && booking.phone !== "-" && <span style={{ color: "#3A3A3A", fontSize: "0.78rem", marginLeft: "10px" }}>{booking.phone}</span>}
                          </div>
                          <div style={{ color: "var(--gold)", fontSize: "0.85rem", fontWeight: 600, flexShrink: 0 }}>{booking.service?.price} TND</div>
                          {!isDone && (
                            <div style={{ display: "flex", gap: "6px", flexShrink: 0 }}>
                              <button onClick={() => updateStatus(booking.id, "done")} style={{ background: "none", border: "1px solid #2A2A2A", color: "var(--green)", padding: "5px 10px", cursor: "pointer", fontSize: "0.72rem", fontFamily: "'DM Sans', sans-serif", transition: "all 0.2s" }}>✓ Terminé</button>
                              <button onClick={() => updateStatus(booking.id, "cancelled")} style={{ background: "none", border: "1px solid #2A2A2A", color: "var(--red)", padding: "5px 10px", cursor: "pointer", fontSize: "0.72rem", fontFamily: "'DM Sans', sans-serif", transition: "all 0.2s" }}>✕ Annuler</button>
                            </div>
                          )}
                        </>
                      ) : (
                        <span style={{ color: "#C8C0B0", fontSize: "0.82rem" }}>— Libre</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ALL tab */}
          {adminTab === "all" && (
            <div>
              {bookings.length === 0 ? (
                <p style={{ color: "#C8C0B0", textAlign: "center", padding: "60px", fontFamily: "'Cormorant Garamond', serif", fontSize: "1.2rem" }}>Aucune réservation pour le moment.</p>
              ) : (
                <div style={{ display: "grid", gap: "6px" }}>
                  {[...bookings].reverse().map((b) => (
                    <div key={b.id} style={{ display: "flex", gap: "12px", alignItems: "center", padding: "14px 16px", background: "var(--bg2)", border: "1px solid var(--border)", flexWrap: "wrap", opacity: b.status === "cancelled" ? 0.45 : 1 }}>
                      <span className={`badge ${b.status === "cancelled" ? "badge-cancelled" : b.status === "done" ? "badge-done" : b.type === "walkin" ? "badge-walkin" : b.type === "whatsapp" ? "badge-whatsapp" : "badge-online"}`}>
                        {b.status === "cancelled" ? "ANNULÉ" : b.status === "done" ? "TERMINÉ" : b.type === "walkin" ? "WALK-IN" : b.type === "whatsapp" ? "📱 WHATSAPP" : "EN LIGNE"}
                      </span>
                      <div style={{ flex: 1, minWidth: "110px" }}>
                        <div style={{ fontWeight: 500, fontSize: "0.9rem" }}>{b.name}</div>
                        <div style={{ color: "#B0A898", fontSize: "0.78rem" }}>{b.phone !== "-" ? b.phone : ""}</div>
                      </div>
                      <div style={{ color: "var(--muted)", fontSize: "0.82rem", minWidth: "100px" }}>
                        <div>{b.date}</div>
                        <div style={{ color: "var(--gold)" }}>{b.slot}</div>
                      </div>
                      <div style={{ color: "var(--muted)", fontSize: "0.82rem", minWidth: "110px" }}>{b.service?.name}</div>
                      <div style={{ color: "var(--gold)", fontWeight: 700, fontFamily: "'Cormorant Garamond', serif", fontSize: "1.1rem", flexShrink: 0 }}>{b.service?.price} TND</div>
                      {b.status === "confirmed" && (
                        <div style={{ display: "flex", gap: "6px", flexShrink: 0 }}>
                          <button onClick={() => updateStatus(b.id, "done")} style={{ background: "none", border: "1px solid #2A2A2A", color: "var(--green)", padding: "5px 8px", cursor: "pointer", fontSize: "0.72rem", fontFamily: "'DM Sans', sans-serif" }}>✓</button>
                          <button onClick={() => updateStatus(b.id, "cancelled")} style={{ background: "none", border: "1px solid #2A2A2A", color: "var(--red)", padding: "5px 8px", cursor: "pointer", fontSize: "0.72rem", fontFamily: "'DM Sans', sans-serif" }}>✕</button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* WALK-IN tab */}
          {adminTab === "walkin" && (
            <div style={{ maxWidth: "520px" }}>
              <h3 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "1.6rem", marginBottom: "10px", fontWeight: 600 }}>Enregistrer un Walk-in</h3>
              <p style={{ color: "var(--muted)", fontSize: "0.88rem", marginBottom: "32px", lineHeight: 1.75 }}>
                Un client arrive directement en salon ? Enregistrez-le ici. Le créneau sera <span style={{ color: "var(--gold)" }}>immédiatement bloqué</span> en ligne, empêchant tout doublon de réservation.
              </p>

              <div style={{ display: "grid", gap: "16px" }}>
                <div>
                  <label style={{ color: "#444", fontSize: "0.72rem", letterSpacing: "2.5px", textTransform: "uppercase", display: "block", marginBottom: "8px", fontWeight: 500 }}>Date</label>
                  <input type="date" value={adminDate} onChange={(e) => setAdminDate(e.target.value)} />
                </div>
                <div>
                  <label style={{ color: "#444", fontSize: "0.72rem", letterSpacing: "2.5px", textTransform: "uppercase", display: "block", marginBottom: "8px", fontWeight: 500 }}>Nom du client (optionnel)</label>
                  <input value={wiName} onChange={(e) => setWiName(e.target.value)} placeholder="Laisser vide pour 'Walk-in'" />
                </div>
                <div>
                  <label style={{ color: "#444", fontSize: "0.72rem", letterSpacing: "2.5px", textTransform: "uppercase", display: "block", marginBottom: "8px", fontWeight: 500 }}>Service</label>
                  <select value={wiService?.id || ""} onChange={(e) => setWiService(SERVICES.find((s) => s.id === Number(e.target.value)))}>
                    <option value="">-- Choisir un service --</option>
                    {SERVICES.map((s) => <option key={s.id} value={s.id}>{s.name} — {s.price} TND</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ color: "#444", fontSize: "0.72rem", letterSpacing: "2.5px", textTransform: "uppercase", display: "block", marginBottom: "12px", fontWeight: 500 }}>
                    Créneau — <span style={{ color: "var(--muted)", textTransform: "none", letterSpacing: 0, fontSize: "0.85rem" }}>Les créneaux barrés sont déjà pris</span>
                  </label>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: "6px" }}>
                    {ALL_SLOTS.map((slot) => {
                      const taken = takenSlots(adminDate).includes(slot);
                      return (
                        <button key={slot} className={`slot-btn ${wiSlot === slot ? "sel" : ""}`} disabled={taken} onClick={() => setWiSlot(slot)}>
                          {slot}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div style={{ marginTop: "30px" }}>
                <button className="btn-gold" disabled={!wiSlot || !wiService} onClick={addWalkIn} style={{ width: "100%", padding: "16px", fontSize: "0.9rem" }}>
                  ✓ Enregistrer le Walk-in
                </button>
              </div>
            </div>
          )}

          {/* STATS tab */}
          {adminTab === "stats" && (
            <div className="anim">
              {!stats ? (
                <p style={{ color: "var(--muted)", textAlign: "center", padding: "60px" }}>Chargement des statistiques…</p>
              ) : (() => {
                const s = stats.summary;
                const cancRate = s.total_all > 0 ? Math.round((s.total_cancelled / s.total_all) * 100) : 0;
                const doneRate = s.total_all > 0 ? Math.round(((s.total_done) / (s.total_all - s.total_cancelled || 1)) * 100) : 0;
                const maxRev = Math.max(...(stats.byDay.map(d => d.revenue || 0)), 1);

                return (
                  <div style={{ display: "grid", gap: "28px" }}>

                    {/* KPI cards */}
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px,1fr))", gap: "10px" }}>
                      {[
                        { label: "Chiffre d'affaires total", val: `${s.total_revenue || 0} TND`, gold: true },
                        { label: "CA aujourd'hui",           val: `${s.today_revenue || 0} TND`, gold: true },
                        { label: "Rendez-vous total",        val: s.total_all },
                        { label: "Aujourd'hui",              val: s.today_count || 0 },
                        { label: "Taux d'annulation",        val: `${cancRate}%` },
                        { label: "Taux de complétion",       val: `${doneRate}%` },
                      ].map(k => (
                        <div key={k.label} className="stat-card">
                          <div style={{ color: k.gold ? "var(--gold)" : "var(--text)", fontFamily: "'Cormorant Garamond', serif", fontSize: k.gold ? "1.8rem" : "2.2rem", fontWeight: 700, lineHeight: 1 }}>{k.val}</div>
                          <div style={{ color: "#B0A898", fontSize: "0.72rem", marginTop: "6px", letterSpacing: "0.5px", lineHeight: 1.4 }}>{k.label}</div>
                        </div>
                      ))}
                    </div>

                    {/* Source breakdown */}
                    <div style={{ background: "var(--bg2)", border: "1px solid var(--border)", padding: "24px" }}>
                      <div style={{ color: "#B0A898", fontSize: "0.7rem", letterSpacing: "3px", textTransform: "uppercase", marginBottom: "20px", fontWeight: 500 }}>Origine des réservations</div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: "12px", textAlign: "center" }}>
                        {[
                          { label: "🌐 Site web",   val: s.src_online   || 0, color: "var(--green)"   },
                          { label: "📱 WhatsApp",   val: s.src_whatsapp || 0, color: "#128C7E"        },
                          { label: "🚶 Walk-in",    val: s.src_walkin   || 0, color: "var(--gold)"    },
                        ].map(src => {
                          const total = (s.src_online||0) + (s.src_whatsapp||0) + (s.src_walkin||0) || 1;
                          const pct   = Math.round((src.val / total) * 100);
                          return (
                            <div key={src.label}>
                              <div style={{ fontSize: "0.82rem", color: "var(--muted)", marginBottom: "8px" }}>{src.label}</div>
                              <div style={{ height: "6px", background: "var(--bg3)", borderRadius: "3px", overflow: "hidden", marginBottom: "8px" }}>
                                <div style={{ height: "100%", width: `${pct}%`, background: src.color, transition: "width 0.6s ease", borderRadius: "3px" }} />
                              </div>
                              <div style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "1.6rem", fontWeight: 700, color: src.color }}>{src.val}</div>
                              <div style={{ color: "#B0A898", fontSize: "0.75rem" }}>{pct}%</div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Status breakdown */}
                    <div style={{ background: "var(--bg2)", border: "1px solid var(--border)", padding: "24px" }}>
                      <div style={{ color: "#B0A898", fontSize: "0.7rem", letterSpacing: "3px", textTransform: "uppercase", marginBottom: "20px", fontWeight: 500 }}>Statuts</div>
                      <div style={{ display: "grid", gap: "10px" }}>
                        {[
                          { label: "Confirmés (en attente)", val: s.total_confirmed, color: "var(--gold)",  pct: s.total_all },
                          { label: "Terminés",               val: s.total_done,      color: "var(--green)", pct: s.total_all },
                          { label: "Annulés",                val: s.total_cancelled, color: "var(--red)",   pct: s.total_all },
                        ].map(row => (
                          <div key={row.label} style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                            <div style={{ width: "130px", flexShrink: 0, color: "var(--muted)", fontSize: "0.82rem" }}>{row.label}</div>
                            <div style={{ flex: 1, height: "8px", background: "var(--bg3)", borderRadius: "4px", overflow: "hidden" }}>
                              <div style={{ height: "100%", width: `${Math.round(((row.val||0)/(row.pct||1))*100)}%`, background: row.color, borderRadius: "4px", transition: "width 0.6s ease" }} />
                            </div>
                            <div style={{ width: "36px", textAlign: "right", color: row.color, fontWeight: 600, fontSize: "0.88rem" }}>{row.val || 0}</div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Top services */}
                    {stats.topServices.length > 0 && (
                      <div style={{ background: "var(--bg2)", border: "1px solid var(--border)", padding: "24px" }}>
                        <div style={{ color: "#B0A898", fontSize: "0.7rem", letterSpacing: "3px", textTransform: "uppercase", marginBottom: "20px", fontWeight: 500 }}>Services les plus demandés</div>
                        <div style={{ display: "grid", gap: "10px" }}>
                          {stats.topServices.map((svc, i) => {
                            const maxCount = stats.topServices[0].total || 1;
                            return (
                              <div key={svc.service_name} style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                                <div style={{ width: "24px", textAlign: "center", color: i === 0 ? "var(--gold)" : "var(--muted)", fontSize: "0.8rem", fontWeight: 700 }}>{i + 1}</div>
                                <div style={{ width: "20px", textAlign: "center" }}>{svc.service_icon}</div>
                                <div style={{ width: "140px", flexShrink: 0, fontSize: "0.85rem" }}>{svc.service_name}</div>
                                <div style={{ flex: 1, height: "6px", background: "var(--bg3)", borderRadius: "3px", overflow: "hidden" }}>
                                  <div style={{ height: "100%", width: `${Math.round((svc.total / maxCount) * 100)}%`, background: i === 0 ? "var(--gold)" : "var(--border)", borderRadius: "3px", transition: "width 0.6s ease" }} />
                                </div>
                                <div style={{ width: "28px", textAlign: "right", color: "var(--muted)", fontSize: "0.82rem" }}>{svc.total}</div>
                                <div style={{ width: "72px", textAlign: "right", color: "var(--gold)", fontSize: "0.82rem", fontWeight: 600 }}>{svc.revenue} TND</div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* 30-day revenue bar chart */}
                    {stats.byDay.length > 0 && (
                      <div style={{ background: "var(--bg2)", border: "1px solid var(--border)", padding: "24px" }}>
                        <div style={{ color: "#B0A898", fontSize: "0.7rem", letterSpacing: "3px", textTransform: "uppercase", marginBottom: "20px", fontWeight: 500 }}>Activité — 30 derniers jours</div>
                        <div style={{ display: "flex", alignItems: "flex-end", gap: "3px", height: "100px", overflowX: "auto", paddingBottom: "8px" }}>
                          {stats.byDay.map(day => {
                            const h = Math.max(4, Math.round(((day.revenue || 0) / maxRev) * 96));
                            const d = new Date(day.date + "T00:00:00");
                            const label = `${d.getDate()}/${d.getMonth()+1}`;
                            return (
                              <div key={day.date} title={`${day.date}\n${day.confirmed} RDV — ${day.revenue||0} TND`}
                                style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px", flex: "0 0 auto", minWidth: "22px", cursor: "default" }}>
                                <div style={{ width: "14px", height: `${h}px`, background: day.revenue > 0 ? "var(--gold)" : "var(--bg4)", borderRadius: "2px 2px 0 0", transition: "height 0.4s ease" }} />
                                <div style={{ color: "#3A3A3A", fontSize: "0.58rem", transform: "rotate(-45deg)", transformOrigin: "top left", whiteSpace: "nowrap", marginLeft: "6px" }}>{label}</div>
                              </div>
                            );
                          })}
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", marginTop: "24px", fontSize: "0.78rem", color: "var(--muted)" }}>
                          <span>Total 30j : <strong style={{ color: "var(--text)" }}>{stats.byDay.reduce((a, d) => a + (d.confirmed||0), 0)} RDV</strong></span>
                          <span>CA 30j : <strong style={{ color: "var(--gold)" }}>{stats.byDay.reduce((a, d) => a + (d.revenue||0), 0)} TND</strong></span>
                        </div>
                      </div>
                    )}

                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
