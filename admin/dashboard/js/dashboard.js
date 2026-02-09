/* dashboard/js/dashboard.js
   Robust version:
   - Works even if localStorage key is "admin_user" OR "user"
   - Mobile menu works reliably
   - UI loads even if Supabase import fails
   - Uses DOMContentLoaded + defer-friendly
*/

document.addEventListener("DOMContentLoaded", () => {
  // ====== SUPABASE CONFIG ======
  const SUPABASE_URL = "https://jfdsyybwmiettqtkmqqq.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_a3zzH3cRVAcSNhM8Ydii6Q_1vMeBD5s";

  // ====== HELPERS ======
  const $ = (id) => document.getElementById(id);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  const setText = (id, value) => {
    const el = $(id);
    if (!el) return;
    el.textContent = value ?? "—";
  };

  const initialsFrom = (name) => {
    const s = String(name || "").trim();
    if (!s) return "—";
    const parts = s.split(/\s+/).filter(Boolean);
    const a = parts[0]?.[0] || "";
    const b = parts.length > 1 ? parts[parts.length - 1]?.[0] : "";
    return (a + b).toUpperCase() || s[0].toUpperCase();
  };

  const escapeHtml = (str) =>
    String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");

  const formatDate = (d) => {
    if (!d) return "—";
    const dt = new Date(d);
    if (Number.isNaN(dt.getTime())) return String(d);
    return dt.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "2-digit" });
  };

  const isoDateOnly = (dt) => {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, "0");
    const d = String(dt.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  };

  const daysFromNow = (n) => {
    const dt = new Date();
    dt.setDate(dt.getDate() + n);
    return dt;
  };

  // ====== AUTH (localStorage) ======
  // Accept both keys to avoid “nothing works” issues.
  const raw = localStorage.getItem("admin_user") || localStorage.getItem("user");

  if (!raw) {
    // No session -> send to login (use relative path to avoid broken absolute "/login.html")
    window.location.href = "../login.html";
    return;
  }

  let currentUser;
  try {
    currentUser = JSON.parse(raw);
  } catch {
    localStorage.removeItem("admin_user");
    localStorage.removeItem("user");
    window.location.href = "../login.html";
    return;
  }

  // ====== MOBILE MENU ======
  const sidebar = $("sidebar");
  const overlay = $("overlay");
  const openBtn = $("mobileMenuBtn");
  const closeBtn = $("closeMobileMenuBtn");

  const openMobileMenu = () => {
    if (!sidebar || !overlay) return;
    sidebar.classList.remove("-translate-x-full");
    sidebar.classList.add("translate-x-0");
    overlay.classList.remove("hidden");
  };

  const closeMobileMenu = () => {
    if (!sidebar || !overlay) return;
    sidebar.classList.add("-translate-x-full");
    sidebar.classList.remove("translate-x-0");
    overlay.classList.add("hidden");
  };

  if (openBtn) openBtn.addEventListener("click", openMobileMenu);
  if (closeBtn) closeBtn.addEventListener("click", closeMobileMenu);
  if (overlay) overlay.addEventListener("click", closeMobileMenu);

  // ====== LOGOUT ======
  const logoutBtn = $("logoutBtn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", () => {
      localStorage.removeItem("admin_user");
      localStorage.removeItem("user");
      localStorage.removeItem("current_event_id");
      window.location.href = "../login.html";
    });
  }

  // ====== FILL USER UI ======
  const displayName = currentUser.full_name || currentUser.username || "Admin";
  setText("sidebarFullName", displayName);
  setText("sidebarEmail", currentUser.email || "—");
  setText("sidebarRole", String(currentUser.role || "admin").replaceAll("_", " "));

  setText("topUserName", displayName);
  setText(
    "topUserMeta",
    `${currentUser.position || "—"} • ${String(currentUser.role || "admin").replaceAll("_", " ")}`
  );
  setText("userInitials", initialsFrom(displayName));

  setText("mobileUserName", displayName);
  setText("footerYear", new Date().getFullYear());

  // ====== NAVIGATION ======
  const pageMeta = {
    overview: { title: "Overview", subtitle: "Welcome back. Monitor and manage your operations." },
    events: { title: "Events", subtitle: "View and manage all created events." },
    "create-event": { title: "Create Event", subtitle: "Create a new event record." },
    organizers: { title: "Organizers", subtitle: "Manage organizers and staff." },
    "assign-organizer": { title: "Assign Organizer", subtitle: "Attach an organizer to an event." },
    "timeline-templates": { title: "Timeline Templates", subtitle: "Build reusable stage templates." },
    settings: { title: "Settings", subtitle: "Account and system settings." },
  };

  const setActiveNav = (page) => {
    $$(".nav-link").forEach((a) => {
      const isActive = a.dataset.page === page;
      a.classList.toggle("bg-white/10", isActive);
      a.classList.toggle("text-white", isActive);
      a.classList.toggle("text-white/80", !isActive);
    });
  };

  const showPage = (page) => {
    $$(".page").forEach((p) => p.classList.toggle("hidden", p.dataset.page !== page));

    const meta = pageMeta[page] || { title: "Dashboard", subtitle: "" };
    setText("pageTitle", meta.title);
    setText("pageSubtitle", meta.subtitle);

    setActiveNav(page);
    closeMobileMenu();

    if (page === "events") loadEventsTable();
  };

  $$(".nav-link").forEach((a) => {
    a.addEventListener("click", (e) => {
      e.preventDefault();
      showPage(a.dataset.page);
    });
  });

  $$(".quickBtn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const to = btn.dataset.goto;
      if (to) showPage(to);
    });
  });

  showPage("overview");

  // ====== SUPABASE CLIENT ======
  let supabase = null;
  (async () => {
    try {
      const mod = await import("https://esm.sh/@supabase/supabase-js@2");
      supabase = mod.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
      await loadStats();
    } catch (e) {
      console.warn("Supabase import failed:", e);
      // UI still works without Supabase
      setText("statTotalEvents", "—");
      setText("statUpcoming", "—");
      setText("statOrganizers", "—");
      setText("statTemplates", "—");
    }
  })();

  // ====== STATS ======
  async function loadStats() {
    if (!supabase) return;

    try {
      const totalRes = await supabase.from("events").select("id", { count: "exact", head: true });
      setText("statTotalEvents", totalRes.count ?? 0);

      const today = isoDateOnly(new Date());
      const in30 = isoDateOnly(daysFromNow(30));

      const upcomingRes = await supabase
        .from("events")
        .select("id", { count: "exact", head: true })
        .gte("event_date", today)
        .lte("event_date", in30);

      setText("statUpcoming", upcomingRes.count ?? 0);

      setText("statOrganizers", "—"); // will work when we add organizer table

      const tmplRes = await supabase.from("timeline_templates").select("id", { count: "exact", head: true });
      setText("statTemplates", tmplRes.error ? "—" : (tmplRes.count ?? 0));
    } catch (err) {
      console.warn("Stats error:", err);
      setText("statTotalEvents", "—");
      setText("statUpcoming", "—");
      setText("statOrganizers", "—");
      setText("statTemplates", "—");
    }
  }

  // ====== EVENTS TABLE ======
  async function loadEventsTable() {
    const body = $("eventsTableBody");
    if (!body) return;

    body.innerHTML = `
      <tr class="border-b border-white/10">
        <td class="py-4 text-white/60" colspan="5">Loading events...</td>
      </tr>
    `;

    if (!supabase) {
      body.innerHTML = `
        <tr class="border-b border-white/10">
          <td class="py-4 text-white/60" colspan="5">Supabase not ready yet. Try again in 2 seconds.</td>
        </tr>
      `;
      return;
    }

    try {
      const { data, error } = await supabase
        .from("events")
        .select("id, title, event_date, venue, status")
        .order("event_date", { ascending: true })
        .limit(50);

      if (error) throw error;

      if (!data || data.length === 0) {
        body.innerHTML = `
          <tr class="border-b border-white/10">
            <td class="py-4 text-white/60" colspan="5">No events yet. Create one.</td>
          </tr>
        `;
        return;
      }

      body.innerHTML = data
        .map((ev) => {
          const status = String(ev.status || "draft").toLowerCase();
          const badgeClass =
            status === "live"
              ? "border-white/20 bg-white/10 text-white"
              : status === "completed"
              ? "border-white/10 bg-white/5 text-white/80"
              : status === "confirmed"
              ? "border-white/20 bg-white/10 text-white/90"
              : "border-white/10 bg-white/5 text-white/70";

          return `
            <tr class="border-b border-white/10 hover:bg-white/5 transition">
              <td class="py-4 pr-3">
                <div class="font-medium text-white">${escapeHtml(ev.title || "Untitled")}</div>
                <div class="text-xs text-white/50">ID: ${escapeHtml(ev.id)}</div>
              </td>
              <td class="py-4 pr-3 text-white/80">${escapeHtml(formatDate(ev.event_date))}</td>
              <td class="py-4 pr-3 text-white/80">${escapeHtml(ev.venue || "—")}</td>
              <td class="py-4 pr-3">
                <span class="inline-flex items-center rounded-full border px-3 py-1 text-xs ${badgeClass}">
                  ${escapeHtml(status.replaceAll("_", " "))}
                </span>
              </td>
              <td class="py-4 text-right">
                <button class="selectEventBtn rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-white/80 hover:bg-white/10 transition"
                  data-event-id="${escapeHtml(ev.id)}">
                  Select
                </button>
              </td>
            </tr>
          `;
        })
        .join("");

      $$(".selectEventBtn").forEach((btn) => {
        btn.addEventListener("click", () => {
          localStorage.setItem("current_event_id", btn.dataset.eventId);
          showPage("assign-organizer");
        });
      });
    } catch (err) {
      console.warn("Events load error:", err);
      body.innerHTML = `
        <tr class="border-b border-white/10">
          <td class="py-4 text-red-200" colspan="5">
            Could not load events. Check:
            <span class="text-white">events table exists</span> + <span class="text-white">RLS allows SELECT</span>.
          </td>
        </tr>
      `;
    }
  }

  // ====== CREATE EVENT FORM ======
  const createEventForm = $("createEventForm");
  const createEventMsg = $("createEventMsg");
  const createEventBtn = $("createEventBtn");

  const msg = (type, text) => {
    if (!createEventMsg) return;
    createEventMsg.classList.remove("hidden");
    createEventMsg.textContent = text;

    createEventMsg.classList.remove("border-red-500/30", "bg-red-500/10", "text-red-200");
    createEventMsg.classList.remove("border-emerald-500/30", "bg-emerald-500/10", "text-emerald-200");

    if (type === "error") createEventMsg.classList.add("border-red-500/30", "bg-red-500/10", "text-red-200");
    else createEventMsg.classList.add("border-emerald-500/30", "bg-emerald-500/10", "text-emerald-200");
  };

  const setCreating = (loading) => {
    if (!createEventBtn) return;
    createEventBtn.disabled = loading;
    createEventBtn.textContent = loading ? "Creating..." : "Create Event";
    createEventBtn.classList.toggle("opacity-60", loading);
    createEventBtn.classList.toggle("cursor-not-allowed", loading);
  };

  if (createEventForm) {
    createEventForm.addEventListener("submit", async (e) => {
      e.preventDefault();

      if (!supabase) {
        msg("error", "Supabase not ready yet. Wait 2 seconds and try again.");
        return;
      }

      const title = ($("eventTitle")?.value || "").trim();
      const event_date = $("eventDate")?.value || "";
      const status = $("eventStatus")?.value || "draft";
      const venue = ($("eventVenue")?.value || "").trim();

      if (!title || !event_date) {
        msg("error", "Please enter event title and date.");
        return;
      }

      try {
        setCreating(true);

        const { data, error } = await supabase
          .from("events")
          .insert([{ title, event_date, status, venue, created_by: currentUser.id || null }])
          .select("id, title")
          .single();

        if (error) throw error;

        msg("success", `Event created: "${data.title}". You can now assign an organizer.`);
        localStorage.setItem("current_event_id", data.id);

        await loadStats();
        showPage("events"); // show list after create
      } catch (err) {
        console.error(err);
        msg("error", err?.message || "Could not create event. Check RLS INSERT policy.");
      } finally {
        setCreating(false);
      }
    });
  }
});
