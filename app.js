
const SUPABASE_URL = "https://edjwnpbjmpacftxbglbx.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_7C7FbFcevgoVAL3dNxdXoQ_baIQe8Bz";

const configured =
  !SUPABASE_URL.startsWith("YOUR_") &&
  !SUPABASE_ANON_KEY.startsWith("YOUR_");

const sb = configured
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

const $ = id => document.getElementById(id);

const nicknameInput = $("nickname");
if (nicknameInput) {
  const updateNicknameGlow = () => nicknameInput.classList.toggle("nickname-filled", nicknameInput.value.trim().length > 0);
  nicknameInput.addEventListener("input", updateNicknameGlow);
  updateNicknameGlow();
}

let currentEvent = null;
let categories = [];
let currentUser = null;
let isAdmin = false;
let isOpen = true;
let adminLoaded = false;
let lastStatsLoadedAt = 0;
let lastRecordsLoadedAt = 0;
let selectedRecordClass = "Все классы";
let selectedRecordWeather = "Все условия";
let recordsSort = { key: "class_name", direction: "asc" };
const recordClasses = ["F1", "Group C (Прототипы)", "Stock Car Pro (NASCAR)", "GT1", "LMP", "GT CLASSICS (Туринги 70-х)", "GT3", "GT4"];

let gt3Races = [];
let gt3Laps = [];
let gt3Events = [];

const categoryOrder = [
  "track",
  "car_class",
  "weather",
  "time_of_day",
  "damage"
];

const labels = {
  track: "Трасса",
  car_class: "Класс автомобиля",
  weather: "Погода",
  time_of_day: "Время суток",
  damage: "Повреждения"
};

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}


function ensureToastStack() {
  let stack = document.getElementById("ui-toast-stack");
  if (!stack) {
    stack = document.createElement("div");
    stack.id = "ui-toast-stack";
    stack.className = "ui-toast-stack";
    stack.setAttribute("aria-live", "polite");
    stack.setAttribute("aria-atomic", "false");
    document.body.appendChild(stack);
  }
  return stack;
}

function showNotice(message) {
  const text = String(message ?? "");
  const lower = text.toLowerCase();
  const isError = /не удалось|ошиб|неверн|нельзя|нельзя|проверь|не заполн|уже проголосовали|сначала проведи/.test(lower);
  const isWarning = /удал|закрыть|нельзя|повторно/.test(lower);
  const type = isError ? "error" : (isWarning ? "warning" : "success");
  const title = lower.includes("голос сохранён") || lower.includes("голос сохранен")
    ? "Голос принят"
    : (isError ? "Не получилось" : (isWarning ? "Обрати внимание" : "Готово"));
  const icon = isError ? "!" : (isWarning ? "!" : "✓");
  const toast = document.createElement("div");
  toast.className = "ui-toast is-" + type;
  const iconEl = document.createElement("div");
  iconEl.className = "ui-toast-icon";
  iconEl.textContent = icon;
  const body = document.createElement("div");
  const titleEl = document.createElement("div");
  titleEl.className = "ui-toast-title";
  titleEl.textContent = title;
  const messageEl = document.createElement("div");
  messageEl.className = "ui-toast-message";
  messageEl.textContent = text;
  body.append(titleEl, messageEl);
  const close = document.createElement("button");
  close.className = "ui-toast-close";
  close.type = "button";
  close.setAttribute("aria-label", "Закрыть уведомление");
  close.textContent = "×";
  const remove = () => {
    if (!toast.isConnected) return;
    toast.classList.add("is-leaving");
    setTimeout(() => toast.remove(), 210);
  };
  close.addEventListener("click", remove);
  toast.append(iconEl, body, close);
  ensureToastStack().appendChild(toast);
  const duration = type === "error" ? 5600 : 3900;
  const timer = setTimeout(remove, duration);
  close.addEventListener("click", () => clearTimeout(timer), { once: true });
}

function showConfirm(message, options = {}) {
  return new Promise(resolve => {
    const backdrop = document.createElement("div");
    backdrop.className = "ui-dialog-backdrop";
    const dialog = document.createElement("section");
    dialog.className = "ui-dialog";
    dialog.setAttribute("role", "alertdialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", options.title || "Подтверждение");
    const isDanger = options.danger ?? /удалить|полностью удалить|удалить все/.test(String(message ?? "").toLowerCase());
    const icon = document.createElement("div");
    icon.className = "ui-dialog-icon";
    icon.textContent = isDanger ? "!" : "?";
    const title = document.createElement("h2");
    title.className = "ui-dialog-title";
    title.textContent = options.title || (isDanger ? "Подтвердить удаление?" : "Нужно подтверждение");
    const text = document.createElement("div");
    text.className = "ui-dialog-message";
    text.textContent = String(message ?? "");
    const actions = document.createElement("div");
    actions.className = "ui-dialog-actions";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "ui-dialog-btn";
    cancel.textContent = options.cancelText || "Отмена";
    const accept = document.createElement("button");
    accept.type = "button";
    accept.className = "ui-dialog-btn " + (isDanger ? "danger" : "primary");
    accept.textContent = options.confirmText || (isDanger ? "Удалить" : "Продолжить");
    actions.append(cancel, accept);
    dialog.append(icon, title, text, actions);
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);
    const finish = value => {
      document.removeEventListener("keydown", onKey);
      backdrop.remove();
      resolve(value);
    };
    const onKey = event => {
      if (event.key === "Escape") finish(false);
      if (event.key === "Enter") finish(true);
    };
    cancel.addEventListener("click", () => finish(false));
    accept.addEventListener("click", () => finish(true));
    backdrop.addEventListener("click", event => {
      if (event.target === backdrop) finish(false);
    });
    document.addEventListener("keydown", onKey);
    accept.focus();
  });
}

function optionLabel(id) {
  const option = categories.find(o => o.id === id);
  return option ? option.label : String(id);
}

function resultValues(value) {
  if (Array.isArray(value)) return value;
  if (value) return [value, value];
  return [];
}

function normalizedVotes(selections, category) {
  const value = selections?.[category];

  if (Array.isArray(value)) {
    if (value.length === 1) return [value[0], value[0]];
    return value.slice(0, 2);
  }

  if (value) return [value, value];
  return [];
}

function formatVoteTime(value) {
  if (!value) return "Время неизвестно";

  return new Date(value).toLocaleString("ru-RU", {
    timeZone: "Asia/Almaty",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

function formatLapTime(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(Number(ms))) {
    return "—";
  }

  const value = Math.round(Number(ms));
  const minutes = Math.floor(value / 60000);
  const seconds = Math.floor((value % 60000) / 1000);
  const milliseconds = value % 1000;

  return `${minutes}:${String(seconds).padStart(2, "0")}.${String(milliseconds).padStart(3, "0")}`;
}

function parseLapTime(value) {
  const match = String(value).trim().match(/^(\d+):([0-5]?\d)(?:[.,](\d{1,3}))?$/);
  if (!match) return null;

  const minutes = Number(match[1]);
  const seconds = Number(match[2]);
  const fraction = Number((match[3] || "").padEnd(3, "0"));
  const result = minutes * 60000 + seconds * 1000 + fraction;

  return result > 0 ? result : null;
}

function isGT3Class(id) {
  return optionLabel(id).toUpperCase().includes("GT3");
}

function getRaceLaps(raceId) {
  return gt3Laps
    .filter(lap => lap.race_result_id === raceId)
    .sort((a, b) => a.lap_ms - b.lap_ms);
}

function getBestRecord(trackName, className) {
  const trackKey = String(trackName || "").trim().toLowerCase();
  const classKey = normalizeRecordClass(className);

  const raceIds = gt3Races
    .filter(race =>
      String(race.track_name || "").trim().toLowerCase() === trackKey &&
      normalizeRecordClass(raceClassName(race)) === classKey
    )
    .map(race => race.id);

  return gt3Laps
    .filter(lap => raceIds.includes(lap.race_result_id))
    .sort((a, b) => a.lap_ms - b.lap_ms)[0] || null;
}

function getRaceTitle(race) {
  const event = gt3Events.find(item => item.id === race.event_id);
  return event?.title || "Гоночный вечер";
}

function getRaceDate(race) {
  const event = gt3Events.find(item => item.id === race.event_id);
  const value = event?.created_at || race.created_at;

  if (!value) return "";

  return new Date(value).toLocaleDateString("ru-RU", {
    timeZone: "Asia/Almaty",
    day: "2-digit",
    month: "long",
    year: "numeric"
  });
}

function installExtraStyles() {
  if ($("extra-styles")) return;

  const style = document.createElement("style");
  style.id = "extra-styles";
  style.textContent = `
    .manual-race-dialog{width:min(760px,calc(100vw - 28px));max-height:88vh;overflow:auto}
    .manual-race-kicker{font-size:10px;font-weight:850;letter-spacing:.16em;color:var(--accent);margin-bottom:8px}
    .manual-race-form{margin-top:16px}
    .manual-race-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
    .manual-race-section{min-width:0;padding:12px;border:1px solid var(--line);border-radius:12px;background:#0d1720}
    .manual-race-section-title{display:grid;gap:3px;margin-bottom:12px}
    .manual-race-section-title span{font-size:9px;letter-spacing:.14em;color:var(--accent);font-weight:850}
    .manual-race-section-title strong{font-size:15px}
    .manual-race-field{display:grid;gap:5px;margin-top:10px;min-width:0}
    .manual-race-field>span{font-size:11px;color:var(--muted);font-weight:750}
    .manual-race-field select{width:100%;min-width:0;min-height:40px;padding:8px 30px 8px 10px;border:1px solid var(--line);border-radius:8px;background:#111e29;color:var(--text);font:inherit;font-size:12px}
    @media(max-width:620px){.manual-race-grid{grid-template-columns:1fr}.manual-race-dialog{padding:18px}.manual-race-section{padding:10px}}
    .voter-list{display:grid;gap:7px;margin-top:14px}
    .voter-card{border:1px solid var(--line);border-radius:10px;background:#0d1720;overflow:hidden}
    .voter-name{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px;font-weight:800;cursor:pointer;list-style:none}
    .voter-name::-webkit-details-marker{display:none}
    .voter-name:after{content:"+";color:var(--muted);font-size:18px;font-weight:500;line-height:1}
    .voter-card[open]>.voter-name{border-bottom:1px solid var(--line)}
    .voter-card[open]>.voter-name:after{content:"−";color:var(--accent)}
    .voter-details{padding:11px 12px 12px}
    .voter-time{font-size:11px;color:var(--accent);margin-bottom:9px}
    .voter-picks{display:grid;gap:5px;font-size:13px;color:var(--muted)}
    .voter-picks strong{color:var(--text)}
    .admin-option{display:flex;align-items:center;gap:10px;padding:10px;border:1px solid var(--line);border-radius:11px;margin-top:8px}
    .admin-option input{width:auto;flex:0 0 auto;margin:0;accent-color:var(--accent)}
    .admin-option span{flex:1;min-width:0}
    .admin-option small{display:block;color:var(--muted);font-size:10px}
    .admin-option.disabled-option{opacity:.55}
    .voter-actions{margin-top:10px;display:flex;justify-content:flex-end}
    .voter-actions button,.admin-option button{font-size:12px}
    .admin-option button{flex:0 0 auto}
    .gt3-race-card{border-top:1px solid var(--line);padding-top:15px;margin-top:15px}
    .gt3-race-card:first-child{border-top:0;padding-top:0;margin-top:10px}
    .gt3-lap-list{display:grid;gap:8px;margin-top:12px}
    .gt3-lap-item{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center;background:#0d1720;border:1px solid var(--line);border-radius:10px;padding:11px}
    .gt3-lap-main{min-width:0}
    .gt3-lap-driver{font-weight:800;overflow-wrap:anywhere}
    .gt3-lap-meta{color:var(--muted);font-size:11px;margin-top:3px}
    .gt3-lap-time{font-weight:900;font-variant-numeric:tabular-nums;white-space:nowrap}
    .gt3-lap-edit{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:10px}
    .gt3-lap-edit input{min-width:0}
    .gt3-lap-actions{display:flex;gap:6px;justify-content:flex-end;flex-wrap:wrap;margin-top:8px}
    .gt3-lap-actions .btn{padding:7px 10px;font-size:12px}
    .gt3-history-card{border:1px solid var(--line);border-radius:12px;background:#0d1720;padding:13px;margin-top:10px}
    .gt3-history-heading{font-weight:800;margin-bottom:4px}
    .gt3-history-sub{color:var(--muted);font-size:11px;margin-bottom:10px}
    .gt3-admin-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
    .gt3-admin-fields .field{min-width:0}
    .gt3-history-lap{border-top:1px solid var(--line);padding-top:10px;margin-top:10px}
    .record-history{display:grid;gap:12px;margin-top:12px}
    .record-class-select-wrap{display:grid;gap:6px;max-width:420px;margin:15px 0 8px}
    .record-class-select-label{font-size:11px;font-weight:750;color:var(--muted)}
    .record-class-select{width:100%;min-width:0;min-height:44px;padding:10px 38px 10px 12px;border:1px solid var(--line);border-radius:10px;background:#0d1720;color:var(--text);font:inherit;font-size:14px;font-weight:750;cursor:pointer;}
    .records-table-wrap{overflow:hidden;max-width:100%}
    .records-table{width:100%;min-width:0;table-layout:fixed}
    .records-table th,.records-table td{padding:8px 4px;box-sizing:border-box;overflow:hidden}
    .records-table td{font-size:11px;overflow-wrap:anywhere}
    .records-table .records-time{white-space:nowrap;text-align:right}
    .records-sort-button{display:inline-flex;align-items:center;gap:2px;padding:0;border:0;background:transparent;color:inherit;font:inherit;font-weight:850;text-transform:inherit;letter-spacing:inherit;cursor:pointer;white-space:nowrap}
    .records-sort-button span{opacity:.7;font-size:11px}
    .records-table-wrap{overflow:hidden!important;width:100%;max-width:100%}
    .records-table{width:100%!important;min-width:0!important;table-layout:fixed!important}
    .records-table th,.records-table td{padding-left:4px!important;padding-right:4px!important;box-sizing:border-box}
    .records-table td:last-child,.records-table th:last-child{white-space:nowrap;text-align:right}
    .record-time-value{max-width:100%;padding:2px 3px!important;font-size:10px!important;letter-spacing:-.045em;box-sizing:border-box}
    .record-driver-name{text-shadow:none!important}

    .records-table{width:100%;min-width:0;table-layout:fixed}
    .records-table th,.records-table td{padding:8px 6px;font-size:12px;overflow-wrap:anywhere;word-break:normal}
    .records-table th{font-size:9px;letter-spacing:.04em}
    .records-table td:last-child,.records-table th:last-child{white-space:nowrap;text-align:right}
    @media(max-width:600px){
      .records-table th,.records-table td{padding:7px 3px;font-size:10px;line-height:1.25}
      .records-table th{font-size:8px}
      .records-table td:first-child{font-size:10px}
      .records-table td:last-child{font-size:10px}
    }
    .gt3-admin-add{border-top:1px solid var(--line);margin-top:12px;padding-top:12px}
    .gt3-admin-add h4{font-size:13px;margin:0 0 8px}
    .admin-page-note{margin-bottom:12px}
    .admin-accordion{padding:0;overflow:hidden}
    .admin-accordion-summary{display:flex;align-items:center;gap:9px;min-height:48px;padding:11px 13px;cursor:pointer;list-style:none;font-weight:800;user-select:none}
    .admin-accordion-summary::-webkit-details-marker{display:none}
    .admin-accordion-summary:after{content:"+";margin-left:auto;color:var(--muted);font-size:20px;font-weight:500;line-height:1}
    .admin-accordion[open]>.admin-accordion-summary{border-bottom:1px solid var(--line)}
    .admin-accordion[open]>.admin-accordion-summary:after{content:"−";color:var(--accent)}
    .admin-accordion-title{display:flex;align-items:center;min-width:0}
    .admin-accordion-meta{margin-left:auto;color:var(--muted);font-size:10px;font-weight:650;white-space:nowrap}
    .admin-accordion-content{padding:12px}
    #admin-categories{display:grid;grid-template-columns:1fr;gap:8px}
    #admin-categories .admin-category-panel{min-width:0}
    #admin-categories .admin-accordion-content{padding:10px 12px 12px}
    #admin-categories .admin-options{margin-top:8px}

    /* Голосование: трассы в две колонки */
    #vote-categories .vote-track-panel .options{
      display:grid;
      grid-template-columns:repeat(2,minmax(0,1fr));
      gap:7px;
    }

    #vote-categories .vote-track-panel .option{
      font-size:12px;
      padding:8px;
      min-width:0;
    }

    #vote-categories .vote-track-panel .option span{
      overflow-wrap:anywhere;
    }

    /* Парные категории: класс/погода и время суток/повреждения */
    #vote-categories .vote-pair-grid{
      display:grid;
      grid-template-columns:repeat(2,minmax(0,1fr));
      gap:10px;
      align-items:start;
    }

    #vote-categories .vote-pair-grid .panel{
      min-width:0;
      padding:12px;
    }

    #vote-categories .vote-pair-grid h2{
      font-size:15px;
    }

    #vote-categories .vote-pair-grid .hint{
      font-size:11px;
    }

    #vote-categories .vote-pair-grid .option{
      font-size:12px;
      padding:8px;
    }

    .event-history-item{
      display:flex;
      align-items:center;
      justify-content:space-between;
      gap:12px;
      padding:11px;
      border:1px solid var(--line);
      border-radius:10px;
      margin-top:8px;
      background:#0d1720;
    }

    .event-history-info{
      min-width:0;
      overflow-wrap:anywhere;
    }

    .event-history-info small{
      display:block;
      margin-top:4px;
      color:var(--muted);
    }

    .event-history-item button{
      flex:0 0 auto;
      font-size:12px;
    }
    .event-history-actions{display:flex;gap:6px;flex:0 0 auto;flex-wrap:wrap}
    .records-table tbody tr.record-row{transition:background .16s ease}
    .records-table tbody tr.record-row-base{background:rgba(255,255,255,.025)}
    .records-table tbody tr.record-row-alt{background:rgba(76,125,157,.13)}
    .records-table tbody tr:hover{background:rgba(255,151,62,.12)}
    .records-table th{color:#9eb2c1;background:rgba(8,17,25,.72)}
    .records-table td{border-bottom:1px solid rgba(154,181,199,.09)}
    .records-table .record-track-cell{font-weight:750;color:#e6edf2}
    .records-table .records-time{font-variant-numeric:tabular-nums;font-weight:850;color:#ffd29b}
    .record-time-value{display:inline-block;padding:4px 7px;border-radius:7px;background:rgba(255,151,62,.11);border:1px solid rgba(255,151,62,.2);white-space:nowrap}
    .record-class-cell{text-align:center}
    .record-class-cell .car-class-emblem{display:inline-flex;align-items:center;justify-content:center;width:31px;height:29px;border:1px solid currentColor;border-radius:8px;font-size:9px;font-weight:950;letter-spacing:-.04em;position:relative;isolation:isolate;filter:drop-shadow(0 0 4px currentColor)}
    .record-class-cell .car-class-emblem:before{content:"";position:absolute;inset:3px;border-radius:5px;background:#101a23;z-index:-1}
    .record-class-cell .car-class-emblem.group-c{color:#9fc9ed}
    .record-class-cell .car-class-emblem.gt1{color:#e7a69b}
    .record-class-cell .car-class-emblem.gt-classics{color:#e7c47e}
    .record-class-cell .car-class-emblem.lmp{color:#8bd4b8}
    .record-class-cell .car-class-emblem.nascar{color:#e8b18b}
    .record-class-cell .car-class-emblem.gt3{color:#8fc8df}
    .record-class-cell .car-class-emblem.gt4{color:#b7b9e8}
    .record-class-cell .car-class-emblem.generic{color:#b7c5d0}
    .record-driver-name{font-weight:800;color:var(--driver-color);text-shadow:none}
    .records-table .records-time{color:#8df0a4;text-shadow:0 0 7px #55e87966,0 0 14px #35d96530}
    .record-time-value{display:inline-block;max-width:100%;box-sizing:border-box;padding:3px 4px;border-radius:6px;background:rgba(66,220,112,.09);border:1px solid rgba(105,242,143,.23);color:#9af5ad;white-space:nowrap;font-size:11px;letter-spacing:-.035em;box-shadow:0 0 7px rgba(63,220,112,.10),inset 0 0 6px rgba(63,220,112,.035)}
    .record-history-dropdown{margin-top:16px;border:1px solid var(--line);border-radius:11px;background:rgba(10,20,29,.58);overflow:hidden}
    .record-history-dropdown>summary{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:13px 14px;cursor:pointer;list-style:none;font-size:13px;font-weight:800}
    .record-history-dropdown>summary::-webkit-details-marker{display:none}
    .record-history-dropdown>summary:after{content:"＋";color:var(--muted);font-size:16px}
    .record-history-dropdown[open]>summary:after{content:"−"}
    .record-history-count{margin-left:auto;color:var(--muted);font-size:11px;font-weight:600}
    .record-history-dropdown-content{padding:0 10px 10px;display:grid;gap:9px}
    .record-history-dropdown .gt3-history-card{margin:0}

    .archived-event-editor{width:min(760px,calc(100vw - 28px));max-height:88vh;overflow:auto}
    .archived-event-form{gap:10px}
    .archived-edit-note{font-size:11px;line-height:1.45;color:var(--muted);padding:9px 10px;border:1px solid var(--line);border-radius:9px;background:#0d1720}
    .archived-edit-race{border:1px solid var(--line);border-radius:11px;padding:11px;background:#0d1720}
    .archived-edit-race h3{margin:0 0 9px;font-size:14px}
    .archived-edit-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
    .archived-edit-field{display:grid;gap:5px;min-width:0;font-size:11px;color:var(--muted)}
    .archived-edit-field select{width:100%;min-width:0;padding:9px 28px 9px 9px;border:1px solid var(--line);border-radius:8px;background:#111e29;color:var(--text);font:inherit;font-size:12px}
    @media(max-width:600px){.archived-edit-grid{grid-template-columns:1fr}.archived-event-editor{padding:16px}}

    .event-form{display:grid;gap:9px}
    .event-form-label{font-size:12px;font-weight:750;color:var(--muted);margin-top:5px}
    .event-form input{width:100%;min-width:0;padding:11px;border:1px solid var(--line);border-radius:10px;background:#0d1720;color:var(--text);font:inherit}
    .event-form input[type=date]{color-scheme:dark}
    .event-history-actions{display:flex;gap:6px;flex:0 0 auto;flex-wrap:wrap}
    .event-form{display:grid;gap:9px}
    .event-form-label{font-size:12px;font-weight:750;color:var(--muted);margin-top:5px}
    .event-form input{width:100%;min-width:0;padding:11px;border:1px solid var(--line);border-radius:10px;background:#0d1720;color:var(--text);font:inherit}
    .event-form input[type=date]{color-scheme:dark}

    .stats-bar-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin-top:12px}
    .stats-bar-card{min-width:0;padding:11px;border:1px solid var(--line);border-radius:11px;background:#0d1720}
    .stats-bar-card h3{font-size:13px;margin:0 0 9px}
    .stats-bar-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:7px;align-items:center;margin:7px 0}
    .stats-bar-name{font-size:11px;min-width:0;overflow-wrap:anywhere}
    .stats-bar-value{font-size:10px;color:var(--muted);white-space:nowrap}
    .stats-bar-track{grid-column:1/-1;height:5px;border-radius:8px;background:#1b2a36;overflow:hidden}
    .stats-bar-fill{height:100%;border-radius:8px}
    .category-icon{display:inline-grid;place-items:center;width:24px;height:24px;margin-right:7px;border-radius:7px;background:#b9f36b12;font-size:15px;vertical-align:-3px}
    .admin-add-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:7px;margin:10px 0}
    .admin-add-row input{min-width:0}.admin-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:8px}
    .admin-options .admin-option{margin:0;padding:8px;min-width:0}
    .admin-option-label{min-width:0;overflow-wrap:anywhere;font-size:12px}
    .admin-option-label small{display:block;color:var(--muted);font-size:10px;margin-top:2px}
    .admin-delete{padding:3px 8px;min-width:30px;font-size:16px;line-height:1}
    #admin-categories{grid-template-columns:repeat(2,minmax(0,1fr))}
    /* Desktop: vote categories use full-width rows, not the generic 3-column layout */
    #vote-categories{grid-template-columns:minmax(0,1fr)}
    @media(hover:none){.option,.tab,.btn{transition:none!important}.option:hover,.tab:hover,.btn:hover{transform:none!important;filter:none!important}}
    @media(max-width:600px){#admin-categories{grid-template-columns:1fr}.admin-options{grid-template-columns:repeat(2,minmax(0,1fr));gap:5px}.admin-options .admin-option{padding:6px;gap:6px}.admin-option-label{font-size:11px}.admin-delete{min-width:26px;padding:2px 6px}}
    @media(max-width:600px){
      .gt3-lap-edit,.gt3-admin-fields{grid-template-columns:1fr}
      .gt3-lap-item{grid-template-columns:1fr}
      .gt3-lap-time{font-size:18px}

      #vote-categories .vote-pair-grid{
        grid-template-columns:repeat(2,minmax(0,1fr));
        gap:7px;
      }

      #vote-categories .vote-pair-grid .panel{
        padding:9px;
      }

      #vote-categories .vote-pair-grid h2{
        font-size:13px;
      }

      #vote-categories .vote-pair-grid .option{
        font-size:11px;
        padding:7px 5px;
      }

      .event-history-item{
        align-items:flex-start;
      }

      .stats-pie-grid{
        grid-template-columns:1fr;
      }

      .stats-pie-layout{
        justify-content:flex-start;
      }

      .stats-pie{
        width:120px;
        height:120px;
        flex-basis:120px;
      }
    }
  `;

  document.head.appendChild(style);
}

function applyEventView() {
  const waitingForEvent = !currentEvent;
  const waiting = $("vote-waiting");
  const activeContent = $("vote-active-content");
  if (waiting) waiting.classList.toggle("hidden", !waitingForEvent);
  if (activeContent) activeContent.classList.toggle("hidden", waitingForEvent);

  if (waitingForEvent) {
    $("event-title").textContent = "Следующий гоночный вечер";
    $("event-state").textContent = "Ожидание нового события";
    $("vote-count").textContent = "Пока нет голосования";
  }

  const publicResultsOnly = Boolean(currentEvent?.result) && !isAdmin;

  document.querySelectorAll(".tab").forEach(button => {
    const name = button.dataset.tab;
    button.classList.toggle("hidden", name === "gt3-admin" && !isAdmin);
  });
  const adminToolsNav = $("admin-tools-nav");
  if (adminToolsNav) adminToolsNav.classList.toggle("hidden", !isAdmin);

  if (publicResultsOnly) {
    $("vote").classList.add("hidden");
    $("gt3-admin").classList.add("hidden");

    const active = document.querySelector(".tab.active");
    if (!active || ["vote", "gt3-admin"].includes(active.dataset.tab)) {
      tab("result");
    }
  }

  if (!isAdmin) {
    $("gt3-admin").classList.add("hidden");
  }
}

function tab(name) {
  if (
    currentEvent?.result &&
    !isAdmin &&
    ["vote", "gt3-admin"].includes(name)
  ) {
    name = "result";
  }

  if (name === "gt3-admin" && !isAdmin) {
    name = "records";
  }

  document.querySelectorAll(".tab").forEach(button => button.classList.toggle("active", button.dataset.tab === name));
  ["vote", "result", "records", "admin", "gt3-admin"].forEach(id => { const section=$(id); if(section) section.classList.toggle("hidden",id!==name); });
  if(name==="result"&&currentEvent&&Date.now()-lastStatsLoadedAt>20000){loadResult();loadVoteStats();}
  if(name==="records"&&Date.now()-lastRecordsLoadedAt>30000)loadGT3Records();
  if(name==="admin"&&currentUser&&!adminLoaded)loadAdmin();
  if(name==="gt3-admin"&&isAdmin&&Date.now()-lastRecordsLoadedAt>30000)loadGT3Records();

  applyEventView();
}

document.querySelectorAll(".tab").forEach(button => {
  button.onclick = () => tab(button.dataset.tab);
});

function msg(id, text) {
  if ($(id)) $(id).textContent = text;
}

function showError(context, error) {
  console.error(context, error);
  $("connection").textContent = context + ": " + error.message;
}

async function init() {
  if (!configured || !sb) {
    $("connection").textContent = "Нужно подключить Supabase";
    return;
  }

  installExtraStyles();

  // Кнопка обновления больше не нужна.
  $("refresh")?.remove();

  $("connection").textContent = "Подключаемся…";

  const { data: ev, error } = await sb
    .from("events")
    .select("*")
    .eq("is_current", true)
    .maybeSingle();

  if (error) {
    showError("Ошибка загрузки события", error);
    return;
  }

  currentEvent = ev;
  isAdmin = false;

  if (!ev) {
    $("connection").textContent = "Нет активного вечера";
    await loadOptions();
    await loadGT3Records();

    if (currentUser) await loadAdmin();
    applyEventView();
    return;
  }

  isOpen = ev.voting_open;
  adminLoaded = false;

  $("event-title").textContent = ev.title;
  $("event-state").textContent = isOpen
    ? "Голосование открыто"
    : "Голосование закрыто";

  $("connection").textContent = "Подключено";
  $("submit-vote").disabled = !isOpen;

  await loadOptions();
  await loadVotesCount();
  await loadGT3Records();
  await loadResult();
  await loadVoteStats();

  if (currentUser) await loadAdmin();

  if (!currentEvent.result && !isAdmin) tab("vote");
  applyEventView();
}

const categoryIcons = {track:"🏁",car_class:"🚘",weather:"🌦️",time_of_day:"🌇",damage:"🔧"};

// Circuit geometry adapted from RaceTracksAPI by LigasAVBrasil: https://github.com/LigasAVBrasil/RaceTracksAPI (CC BY-NC 4.0).
function trackLayoutSvg(trackName) {
  const name = String(trackName || "").toLowerCase();
  const layouts = [
    [/road atlanta/, "M59.7 22 L54.3 30.6 L52.5 33.1 L50.3 34.7 L49.1 35 L47.9 34.8 L45.5 33.7 L41.8 30.5 L38.7 29 L37 26.4 L35.8 25.3 L31.4 23.6 L29.9 22.7 L24.6 15.8 L23.7 15 L21.4 14.5 L5.3 14.6 L4.1 14 L3.4 13 L3 11.5 L3 9.6 L3.5 8.7 L4.3 8.3 L10.9 9.2 L14.2 9.3 L35 7 L40.6 7.7 L50 10.3 L51.1 10.1 L53 9 L54.1 9 L56.1 9.8 L57.9 11.2 L59.1 12.5 L60.3 14.6 L60.9 16.4 L61 18.2 L60.6 20.1 L59.7 22Z"],
    [/^daytona$|daytona(?!.*nascar)/, "M31.9 35.4 L36.4 35 L41.1 33.5 L42.9 32.5 L44.6 31.2 L45.6 30 L45.9 29 L45.5 27.9 L44.4 27 L38.8 25.3 L36.7 25 L32.1 25.1 L30.8 24.8 L30.1 24.2 L30 23.3 L30.5 22.5 L31.5 22 L33.5 21.6 L43.4 21.9 L45.9 21.6 L48.6 20.2 L52.9 16.2 L53.8 15.8 L54.6 15.7 L55.4 16 L55.9 16.7 L55.9 17.7 L55.5 18.7 L54.3 20 L48.6 25.3 L48.1 26 L48.1 26.8 L48.7 27.7 L49.6 28.4 L50.8 28.8 L52.1 28.9 L54.6 28 L57.6 25.8 L59 24.2 L60 22.4 L60.7 20.4 L61 18.3 L60.9 16.2 L60.3 14.2 L59.4 12.2 L58.1 10.6 L55.6 8.6 L52.9 7.4 L49.9 6.8 L44.9 6.6 L29.2 6.7 L27.7 7 L25.5 8.4 L24.3 8.7 L18.9 7 L16.7 6.7 L14.2 6.8 L11.7 7.2 L9.7 7.8 L7.7 8.9 L6.1 10.3 L4.8 11.9 L3.8 13.7 L3.2 15.8 L3 18 L3.2 20.1 L3.9 22.1 L4.9 24 L6.3 25.6 L9.8 28.1 L16.6 31.1 L26.1 34.5 L28.9 35.1 L31.8 35.4Z"],
    [/daytona.*nascar|nascar.*daytona/, "M31.9 35.4 L36.4 35 L41.1 33.5 L42.9 32.5 L44.6 31.2 L45.6 30 L45.9 29 L45.5 27.9 L44.4 27 L38.8 25.3 L36.7 25 L32.1 25.1 L30.8 24.8 L30.1 24.2 L30 23.3 L30.5 22.5 L31.5 22 L33.5 21.6 L43.4 21.9 L45.9 21.6 L48.6 20.2 L52.9 16.2 L53.8 15.8 L54.6 15.7 L55.4 16 L55.9 16.7 L55.9 17.6 L55.5 18.6 L54.3 20 L48.6 25.3 L48.1 26 L48.1 26.8 L48.7 27.7 L49.6 28.4 L50.9 28.8 L52.1 28.9 L54.7 27.9 L57.7 25.8 L59.1 24.2 L60.1 22.3 L60.7 20.3 L61 18.2 L60.8 16.1 L60.3 14.1 L59.4 12.3 L58.1 10.6 L55.7 8.6 L53 7.4 L50 6.9 L45.1 6.6 L29.2 6.7 L27.7 7.1 L25.5 8.4 L24.3 8.7 L18.8 7 L14.2 6.8 L11.8 7.2 L9.7 7.8 L7.7 8.9 L6.1 10.2 L4.8 11.8 L3.8 13.7 L3.2 15.8 L3 17.9 L3.2 20 L3.9 22.1 L4.9 23.9 L6.3 25.6 L8.6 27.4 L11.8 29.1 L13.5 29.6 L16.1 29.8 L17.2 30.1 L19.2 31.9 L20.8 32.8 L27 34.7 L31.8 35.4Z"],
    [/brands hatch/, "M27.1 5.3 L32.2 3.4 L34.1 3 L35.4 3.2 L36.5 3.7 L37.4 4.5 L38.1 5.6 L38.4 6.5 L38.6 7.6 L38.4 11.4 L38.1 14.4 L37.8 15 L37.3 15.4 L36.8 15.5 L36.3 15.4 L35.6 14.7 L35.3 13.7 L35.4 10.5 L35 8.6 L34.3 7.4 L33.1 6.9 L31.6 7 L29 7.8 L26.5 8.7 L23.7 10.1 L22.8 10.7 L22.2 11.5 L21.9 12.3 L21.8 13.1 L22.3 14.2 L23.4 15.1 L29.3 16.8 L31.9 17.8 L44.5 24.3 L45.7 25.1 L46.5 25.8 L47.2 26.8 L47.5 27.9 L47.6 29.1 L47.4 30.3 L44.7 37 L44 37.9 L43.1 38.6 L42.2 38.9 L41 39 L38.6 38.7 L35.5 37.6 L33.1 36 L31.4 34.2 L31.1 33.4 L30.8 32.3 L31 30.2 L32.5 25.5 L32.4 24.6 L32 23.8 L31.4 23.3 L30.5 22.8 L18.8 18.3 L17.6 17.6 L16.9 16.5 L16.4 15 L16.6 13.4 L17.2 11.8 L18.4 10.1 L19.6 9 L21.1 8 L27 5.3Z"],
    [/laguna seca/, "M20.8 34.3 L26 37 L28.8 38 L31.2 38.7 L34.2 39 L37.6 38.9 L39.2 38.7 L40.4 38.1 L40.9 37.3 L41 36.4 L40.5 35.7 L39.8 35.2 L38.5 35.2 L34.8 36.1 L32.8 36.2 L30.6 35.8 L29.2 34.8 L28.7 33.7 L28.6 32.3 L30.1 25.6 L30.8 24.1 L31.9 23 L33.4 22.3 L35.4 22 L38.8 22 L41.4 22.3 L50.5 24.6 L52 24.5 L53.2 23.9 L53.7 23.1 L54.1 22.1 L54.1 19.7 L52.1 8.4 L51.6 7 L50.9 6 L48.9 4.6 L46.1 3.9 L42.6 3.6 L34.4 3.7 L29.7 3 L28.7 3.3 L27.5 4.9 L26.6 5.5 L25 5.7 L21.6 5.4 L20.4 5.8 L19.5 6.4 L18.4 8 L18.2 10 L18.6 12 L20.5 16.4 L20.6 17.8 L20.2 19.1 L19.4 20.1 L18.1 21.1 L13.2 23.3 L10.6 24.7 L10 25.2 L9.9 25.9 L10.2 26.7 L11.2 27.7 L20.8 34.3Z"],
    // Monza 1922 combined road course + high-speed oval, traced from Wikimedia Commons File:Monza_1922.svg (Readro; CC BY-SA 3.0 / CC BY 2.5).
    [/monza\s*old|old\s*monza|monza.*combined|combined.*monza|monza.*10\\s*km|monza.*oval|oval.*monza/, "M37.4 28 C32 28 27 28 22.8 28 C17.4 28 13.2 27.5 10.2 25.8 C7.1 24.1 5.1 20.8 4.4 16.8 C3.9 13.2 3.6 8.5 2.3 5.9 C1.2 3.8 1.3 2.1 3.4 1.4 C5.5 0.7 8.1 0.4 9.1 0.3 C10.4 0.2 11.1 1.3 12.2 2.9 L19.4 11.8 C21.6 14.6 23.1 16.4 25.4 17.3 C28.1 18.4 31.4 18.5 38.4 18.5 L43.5 18.5 C47.2 18.5 48.4 19.5 48.4 21 C48.4 22.5 47.1 23.2 44.2 23.2 L26.2 23.2 C22.7 23.2 20.5 22.1 19.3 20.1 C18.1 18.1 18.1 15.8 18.5 13.9 C19 11.5 20.1 10.1 22.4 9.1 C24.2 8.3 27.1 8.2 32 8.2 L45.2 8.2 C51.5 8.2 55.3 8.2 58 9.8 C61.2 11.7 62.5 15.2 62.5 18.4 C62.5 21.8 61.2 25 58.5 26.7 C56.1 28.1 52.5 28.2 46.5 28.2 L37.4 28Z"],
    [/monza/, "M49.1 35.5 L25.8 35.5 L25.2 35.3 L24.7 34.5 L24.2 34.3 L20.6 35.4 L17.1 35.6 L15.1 35.2 L13.1 34.4 L10.9 32.4 L9.2 29.5 L8.5 26.5 L7.3 18.4 L7 17.9 L5.8 16.9 L3.2 10.8 L3 9.6 L3.3 8.5 L4.1 7.7 L5.3 7.3 L10 6.4 L11.3 6.8 L17.8 15.7 L28.3 25.9 L29.5 26.7 L32 26.9 L34.2 28.1 L36 28.4 L58.7 28.6 L60 29 L60.8 29.9 L61 31 L60.6 32.3 L59.8 33.4 L58.5 34.3 L55.3 35.1 L49.2 35.5Z"],
    [/le mans|sarthe/, "M10.1 24.4 L7.1 22.5 L5.5 21.2 L4.9 20 L4.7 18.2 L4 17.5 L3.5 14.2 L4.1 12.2 L3.2 10.9 L3 9.8 L3.3 7.7 L4.3 6.9 L7.5 6.5 L11.3 6.7 L24.5 9.5 L25.8 10.3 L27.7 10.1 L44.6 13.8 L46 13.6 L47.2 14.3 L50.3 15.2 L57.6 18.9 L59.8 20.1 L61 21.2 L60.8 21.7 L55.8 26.6 L51.4 29.5 L45.3 32.3 L42.8 32.2 L42.5 32.8 L42.2 35.2 L41.8 35.5 L35.9 33.8 L28.4 33.5 L27.6 33 L27 31.5 L26.5 30.8 L25.1 30.1 L23.5 30.4 L22.7 30.3 L22 29.7 L21.6 28.4 L20.9 27.8 L17.4 26.2 L13.9 25.3 L11.5 25.3 L10.1 24.4Z"],
    [/hockenheim/, "M7.4 29.7 L3.4 21.7 L3.1 20.1 L3.3 18.7 L4.6 16 L7 12.8 L15.1 4.1 L16.4 3 L17.2 3 L17.9 3.5 L18.5 4.6 L19.3 7.5 L20.3 8.6 L22.1 9.9 L24.9 11.4 L28.4 12.9 L31.1 13.8 L34 14.3 L39.2 14.6 L43.3 14.1 L47.6 12.9 L59.4 8.5 L60.4 8.5 L60.9 8.9 L60.9 9.5 L60.2 10.1 L49.4 17.1 L47.6 18.1 L44.8 18.4 L37.5 17.1 L35.8 17.3 L35.2 18.2 L35.1 19.3 L36.5 22.3 L36.8 23.4 L36.6 24.4 L36.1 25.5 L35 26.6 L33.2 28 L26.7 32.2 L24.5 33.3 L22.6 33.6 L20.8 33 L19.2 31.5 L14.7 25.9 L13.5 25.3 L12.3 25.6 L11.7 26.2 L11.6 27.1 L12.5 29.9 L13.6 31.1 L16.6 33.4 L17.7 35.2 L17.7 36.2 L17.2 37.2 L15 38.8 L14.1 39 L13.1 38.9 L11.4 37.5 L10.3 36 L7.4 29.8Z"],
    [/suzuka/, "M47.3 15.6 L60.2 29.5 L60.8 30.7 L61 32 L60.7 33.2 L59.9 34 L58.9 34.4 L57.9 34.1 L54.7 29.9 L51 28.7 L50.3 27.9 L49.6 26 L48.7 25 L47.7 24.6 L45.4 24.4 L44.4 23.7 L43.8 22.9 L43.5 22 L44.2 19.5 L44.1 18.4 L43.4 17.4 L42 16.5 L39.6 16 L37.4 16.6 L35 18.3 L32.9 21.2 L31.8 22.2 L30.3 22.8 L28 23 L27.3 22.6 L26.7 21.7 L25.1 15.4 L25.1 13.6 L25.9 11 L25.6 10.3 L25 10.3 L24.5 10.6 L23 13.7 L21.5 15.4 L19.7 16.3 L17.2 16.5 L14.1 15.9 L11.8 14.5 L9.9 12.4 L8 8.8 L7 7.9 L5.8 7.6 L4.4 7.9 L3.4 8.6 L3 9.5 L3.2 10.8 L4.2 12 L9.5 15.1 L15.7 17.4 L26.8 20.5 L29 20.3 L31.4 19.3 L32.8 18.1 L36 14.5 L37.2 13.7 L38.9 14.1 L41.1 12.9 L43.1 12.7 L45.1 13.6 L47.3 15.5Z"],
    [/goiania|goiânia/, "M35.4 29.9 L9.8 29.7 L7.5 29.5 L5.5 28.7 L3.9 27.1 L3 25.1 L3 23 L3.9 21 L5.5 19 L11.3 15.4 L14.5 13.6 L16.9 12.7 L19.2 12.2 L22 12.1 L26.4 12.6 L28.7 13.5 L29.6 14.4 L30.2 15.4 L30.3 16.5 L29.9 17.5 L28.5 18.6 L26.7 19 L25.1 18.7 L21.1 17.1 L19.3 17 L17.6 17.4 L13.7 19.3 L11 21.2 L10.4 22 L10.2 22.8 L10.3 23.5 L10.9 24.2 L12.1 24.9 L13.5 25.1 L19.5 23.9 L27.6 24.8 L30.9 24.6 L33.4 24.1 L35.2 23.4 L36.1 22.3 L36.3 21.2 L35.7 19.1 L36.2 17.8 L37.9 16.6 L40.3 16.2 L42.3 16.4 L44.9 17.1 L58.2 22.2 L60.1 23.3 L61 24.8 L60.8 26.2 L59.6 27.9 L58.1 28.9 L55.8 29.6 L53.2 29.8 L35.4 29.9Z"],
    [/watkins/, "M14.9 31.9 L5.3 31 L3.6 30.3 L3.1 29.3 L3 27.9 L4.7 20.9 L5.8 19.3 L7.3 18.2 L8.8 17.6 L12.3 16.8 L14.3 15.9 L18.1 12.4 L20 11.1 L22.4 10.1 L25.1 9.6 L41 9.3 L45.2 10.5 L46.5 10.3 L49.8 9.3 L51.3 9.3 L52.6 9.7 L53.8 10.6 L54.6 11.9 L54.8 13.4 L54.5 15 L53 16.9 L47 21.4 L46.2 22.7 L46.4 24.2 L47.5 25.3 L49.3 25.9 L59.3 25.5 L60.5 26.1 L61 27.2 L60.9 28.1 L60.4 29 L59.5 29.6 L58.5 30 L42 31.1 L40.7 30.9 L39.7 29.9 L39.5 28.3 L40 27.1 L42.3 23.1 L42.7 21.4 L42.5 20.5 L41.8 19.8 L40.9 19.4 L39.8 19.4 L32.3 20.9 L30.2 22.1 L29.4 23.1 L29 24.4 L28.6 30.4 L28 31.5 L27 32.3 L25.9 32.7 L24.4 32.7 L15 31.9Z"],
    [/nordschleife/, "M24.9 38.7 L23.7 37.4 L22.8 38.6 L21.9 39 L20 38.4 L18.6 38.4 L17.3 36.8 L16.1 36.4 L15.6 35.5 L13.4 33.8 L11.9 31.6 L12.6 28.7 L12.2 26.1 L11.1 23.2 L9.1 21.7 L9.3 21.2 L11.1 20.4 L14 18 L14.7 16.7 L14.8 15.5 L15.4 14.9 L15.3 14 L18.6 11 L18.8 10.3 L18.6 9.2 L17.4 8.8 L16.7 8 L18.2 6.9 L18.9 5.5 L19.5 5.2 L20 5.3 L21.7 6.7 L22.7 6.2 L25.2 6.4 L25.6 6 L26 4.9 L29.4 3.9 L31.1 3 L31.6 3.5 L31.6 6.4 L32.5 7.6 L34.3 8.4 L38.5 9 L40.9 10.4 L42 10.3 L44.1 8.9 L46.2 8.7 L46.2 9.3 L44.4 10.7 L44.3 10.9 L44.6 11 L45.4 10.2 L47.5 9.7 L48.2 9.2 L48.8 8.6 L48.9 7.5 L49.6 6.8 L51.5 7.5 L52.2 8.2 L53.3 8.7 L54 9.7 L53.5 11.3 L54.7 12.1 L54.9 13.4 L54.5 13.8 L53.1 13.7 L52.7 13.9 L51.7 15.6 L51.6 17.6 L51.4 18.1 L50 18.8 L48.6 20.7 L47.2 21.6 L44.4 22.4 L43 21.6 L41.7 22.4 L42.1 23.2 L44 24.3 L44.3 25.2 L44 26 L30.2 34 L28.3 35.8 L26.4 38.4 L24.9 38.7Z"],
    [/sebring/, "M26.4 31 L39.9 31.2 L42.2 30.8 L43.7 29.8 L44.3 29 L44.7 28.1 L45 25.7 L44.9 24 L44.1 20.1 L44 15.6 L43.3 14.2 L42.5 13.7 L40.6 13.2 L38.7 12.1 L38 12 L37.2 12.1 L36.5 12.4 L36 13.1 L34.7 15.7 L33.9 16.8 L31.6 18.8 L29.7 19.9 L27.8 20.7 L25.8 21.1 L23.2 21.4 L12 21.5 L11 21.3 L10.4 20.7 L10.4 20 L12.5 15.9 L13.5 14.8 L14.8 13.8 L20.4 11.5 L23 10 L24.6 8.5 L29.3 3.6 L30.1 3.1 L30.7 3 L31.3 3.2 L33.6 5.3 L34.7 5.8 L35.9 6.1 L37.6 5.9 L40.8 4.7 L42.6 4.3 L45.3 4.1 L46.6 4.6 L47.3 5.5 L47.6 7 L47.2 17.7 L47.3 19.6 L47.6 21.2 L48.3 23 L49.2 24.6 L50.4 26 L52.9 28.4 L53.6 29.9 L53.5 31.2 L52.3 34.1 L52 36.9 L51.6 37.7 L50.4 38.6 L48.6 39 L18.4 38.9 L16.5 38.7 L14.8 38 L13.6 37 L12.9 35.8 L12.7 34.3 L13.1 32.8 L13.8 31.8 L15 31 L16.9 30.7 L26.3 31Z"],
    [/panorama|bathurst/, "M58.8 36 L60.4 27.4 L60.4 26.5 L59.9 25.9 L58.9 25.4 L37.3 21.3 L32.1 20.1 L31.2 19.1 L31.2 17.6 L31.6 16.4 L34.7 11.3 L34.9 9.8 L34.5 8.5 L34 8.1 L33.4 8.1 L31.5 9.4 L30.2 9.9 L27.3 9.4 L26.1 8.6 L24.6 6.2 L23 4.5 L21.6 3.5 L20 3 L18.6 3 L17.3 3.4 L13.9 5.5 L12.7 6.6 L12 8.5 L11.8 13.8 L10.9 16.4 L10.6 18.4 L9.4 19.5 L8.8 21.1 L7.3 22.9 L6.2 24.7 L3.9 26 L3.6 26.5 L3.7 27.2 L4.4 27.9 L6.9 29.5 L8.7 30.3 L35.2 35 L37.7 35.9 L43 38.5 L43.8 38.4 L45.6 37.3 L47 37.1 L57.3 39 L57.8 38.8 L58.2 38.2 L58.8 36Z"],
    [/silverstone/, "M40.1 33.9 L34.1 29.5 L33.1 28.5 L32.5 27.3 L32.1 25.3 L32.2 21.8 L31.8 19.8 L30.7 17.8 L27.8 14.9 L27.3 13.8 L27.4 13.1 L27.8 12.5 L30.2 11.9 L30.9 11.4 L31.1 10.5 L30.5 9.7 L28.8 9 L27.2 8.9 L25.4 9.2 L24.1 9.9 L22.8 11.2 L11.8 24.1 L10.4 26.6 L10.5 28.1 L11.6 29.1 L14.3 29.8 L15.1 31 L15.1 31.7 L14.7 32.3 L14 32.8 L13.2 33 L11.2 32.3 L8.1 30.4 L6.2 28.4 L4.9 26.3 L4.1 23.2 L3 13.4 L3.1 11.7 L3.7 10.2 L4.6 9.2 L5.8 8.4 L8.7 7.4 L17.6 6.5 L23.7 4.8 L28.6 5.5 L31.6 4.1 L33.1 4 L34.8 4.8 L37.1 7.7 L38.8 9.1 L55.2 17 L59 19.3 L60.4 20.6 L61 22.5 L60.4 24.5 L59.3 25.7 L54.3 28.8 L50.7 32.1 L50.4 33.2 L51 34.7 L51.1 35.6 L50.7 36.5 L49.8 37.3 L48 38 L45.9 37.8 L44.4 37 L40.2 33.9Z"],
    [/interlagos/, "M15.2 12.8 L4.9 18.8 L3.5 20.2 L3 21.7 L3.5 23.2 L5.6 25 L6.3 26.1 L6.6 27.3 L6.3 29.8 L6.4 31.6 L6.8 33.1 L7.6 34.6 L8.9 36 L10.5 37.2 L12.4 38 L14.6 38.5 L17.5 38.7 L46.2 38.5 L48.5 38 L50 36.6 L50.6 34.3 L50.3 31.3 L49.3 28.8 L47.6 26.8 L45.4 25.3 L42.9 24 L35.3 21.6 L30.3 19.7 L28.5 18.6 L27.2 17 L26.6 15.6 L26.3 14.2 L26.4 12.9 L26.9 11.7 L27.8 10.5 L29.1 9.5 L32.7 7.5 L34.5 7.2 L35.8 7.8 L36.3 9 L35.9 11.4 L36.1 12.7 L37 13.7 L38.4 14 L39.9 13.2 L43.1 8.7 L44.8 6.9 L46.6 5.8 L48.3 5.7 L49 6.6 L49 7.9 L48.5 9.1 L46.6 11.7 L46 14.4 L46.3 17 L47.7 19.2 L48.9 20.2 L50.2 20.8 L55.6 22.6 L57.8 23 L59.1 22.8 L60 22.2 L60.6 21.1 L61 19.4 L61 17.2 L60.4 15 L59 11.9 L57 8.8 L55.1 6.8 L53.1 5.2 L51.1 4.2 L48.7 3.7 L45 3.3 L40.7 3.4 L36.5 3.8 L32.8 4.6 L29.5 5.7 L24.9 7.7 L15.3 12.8Z"],
    [/imola/, "M23.9 33 L36.3 34.2 L42.4 33.6 L44.7 33.1 L45.8 32.5 L47.5 30.1 L50 28.6 L51.2 27.1 L55.2 16.4 L55.3 15.1 L55 13.1 L55.2 12 L56.2 10.8 L60.6 7.1 L61 6.3 L60.8 5.5 L60 5 L58.8 5 L49.7 6.5 L47.2 6.5 L43.2 5.9 L41.8 6.2 L40.5 7.4 L39.7 9.6 L39.7 12.1 L40.9 17.7 L40.5 19.5 L39.5 20.9 L38.5 21.2 L36.5 20.8 L34.5 20.7 L24.5 21.3 L23.5 21.2 L22.3 20.5 L21.1 20.6 L17.8 22.3 L15.2 23.9 L8.7 30.2 L3.6 33 L3.1 33.5 L3 34.2 L4 36.4 L4.8 36.9 L5.7 37 L6.9 36.7 L11.9 34.5 L15.1 33.5 L18.3 33.1 L23.8 33Z"],
    [/spa-francorchamps|spa/, "M12.8 27.5 L4.2 33.2 L3.7 33.3 L3.2 32.9 L3.2 32.1 L3.8 30.5 L6.6 26.1 L8.4 24.1 L12.7 20.1 L15.6 16.7 L17.1 15.8 L20.5 14.5 L27.1 10.1 L31.5 8.3 L47.2 3.2 L48.4 3 L49.1 3.2 L50.1 4.1 L50.8 4.4 L52 4.4 L53.9 3.8 L55.3 4.2 L56.7 5.6 L60.8 11.2 L60.8 12 L60.5 12.8 L59.8 13.2 L59 13.1 L58 12.4 L56.3 9.7 L55.5 9.3 L54.3 9.3 L50 10.9 L42.6 12.6 L41.1 13.7 L40.4 15.3 L40.3 16.7 L40.6 18 L41.4 19.3 L42.5 20.4 L44.2 21.3 L51 23.5 L52.1 24.2 L52.8 25.7 L52.1 28.2 L52.5 29.8 L53.4 30.7 L57.1 32.7 L58 33.4 L58.2 34.5 L57.7 35.9 L56.4 37.8 L54.9 38.8 L53.5 39 L52.2 38.8 L50.5 38 L48.8 36.9 L45.5 33.7 L42.3 28.6 L40.6 26.5 L38 24.6 L34.6 23.1 L32.9 22.8 L31.1 23 L24.5 25.7 L18.8 26.7 L17.9 26.5 L17.5 25.3 L16.7 25.1 L12.8 27.5Z"]
  ];
  const path = layouts.find(([pattern]) => pattern.test(name))?.[1];
  if (!path) return "";
  const offset = /monza\s*old|old\s*monza|monza.*combined|combined.*monza|monza.*10\\s*km|monza.*oval|oval.*monza/.test(name) ? ' transform="translate(0 6.5)"' : "";
  return `<svg class="track-layout-icon" viewBox="0 0 64 42" role="img" aria-label="Схема трассы" focusable="false"><path d="${path}"${offset}/></svg>`;
}

function voteOptionClass(category, label) {
  const name = String(label || "").toLowerCase();
  if (category === "weather") {
    if (/дожд|ливен|rain|storm|wet/.test(name)) return "weather-rain";
    if (/туман|fog|mist/.test(name)) return "weather-fog";
    if (/ясн|солнеч|clear|sunny|fine/.test(name)) return "weather-clear";
    return "weather-cloud";
  }
  if (category === "damage") {
    return /выкл|отключ|без повреж|off|none|no damage/.test(name)
      ? "damage-off"
      : "damage-on";
  }
  if (category === "time_of_day") {
    if (/ноч|night|midnight/.test(name)) return "time-night";
    if (/утр|рассвет|dawn|sunrise|morning/.test(name)) return "time-morning";
    if (/день|полдень|day|noon|afternoon/.test(name)) return "time-day";
    if (/вечер|закат|dusk|sunset|evening/.test(name)) return "time-evening";
  }
  return "";
}

function renderVoteCategory(cat, extraClass = "") {
  const winners = resultValues(currentEvent?.result?.[cat]).map(String);
  const icon = categoryIcons[cat] || "•";
  return `
    <div class="panel vote-category-panel ${extraClass}" data-vote-category="${cat}">
      <h2><span class="category-icon" aria-hidden="true">${icon}</span>${labels[cat]}</h2>
      <div class="options">
        ${categories
          .filter(option => option.category === cat && option.active)
          .map(option => {
            const layout = cat === "track" ? trackLayoutSvg(option.label) : "";
            const visual = voteOptionClass(cat, option.label);
            const classIdentity = cat === "car_class" ? carClassIdentity(option.label) : null;
            const classEmblem = classIdentity ? `<span class="car-class-emblem ${classIdentity.tone}" aria-hidden="true">${carClassEmblemContent(classIdentity)}</span>` : "";
            const classHint = classIdentity ? `<small class="car-class-hint">${classIdentity.hint}</small>` : "";
            return `
              <label class="option ${winners.includes(String(option.id)) ? "winning-option" : ""} ${cat === "track" ? "track-option" : ""} ${cat === "car_class" ? "vote-car-class-option" : ""} ${visual}">
                <input type="checkbox" name="${cat}" value="${option.id}">
                ${classEmblem}<span class="track-option-content"><span class="track-name">${escapeHtml(option.label)}</span>${layout}</span>${classHint}
              </label>
            `;
          }).join("") ||
          '<div class="muted">Пока нет активных вариантов</div>'}
      </div>
    </div>
  `;
}

function updateVoteCategoryProgress(cat) {
  const panel = document.querySelector(`[data-vote-category="${cat}"]`);
  if (!panel) return;
  const count = panel.querySelectorAll(`input[name="${cat}"]:checked`).length;
  panel.classList.toggle("vote-progress-one", count === 1);
  panel.classList.toggle("vote-progress-two", count === 2);
}

async function loadOptions() {
  const { data, error } = await sb
    .from("options")
    .select("id,category,label,active,sort_order")
    .order("sort_order");

  if (error) {
    showError("Ошибка загрузки вариантов", error);
    return;
  }

  categories = data || [];

  $("vote-categories").innerHTML = `
    <div class="hint" style="margin-bottom:12px">
      Выбери до двух вариантов в каждой категории. Если выберешь один вариант — твой голос в этой категории удвоится.
    </div>

    ${renderVoteCategory("track", "vote-track-panel")}

    <div class="vote-pair-grid">
      ${renderVoteCategory("car_class")}
      ${renderVoteCategory("weather")}
    </div>

    <div class="vote-pair-grid">
      ${renderVoteCategory("time_of_day")}
      ${renderVoteCategory("damage")}
    </div>
  `;

  categoryOrder.forEach(cat => {
    document.querySelectorAll(`input[name="${cat}"]`).forEach(input => {
      // The input event fires immediately after the checkbox's checked state changes.
      // Update the category panel in the same event turn; do not defer the visual update.
      input.addEventListener("input", () => {
        const checked = document.querySelectorAll(`input[name="${cat}"]:checked`);

        if (checked.length > 2) {
          input.checked = false;
          showNotice("Можно выбрать не больше двух вариантов.");
        }

        updateVoteCategoryProgress(cat);
      });

      // Keep change as a fallback for browsers that dispatch it without input.
      input.addEventListener("change", () => updateVoteCategoryProgress(cat));
    });
    updateVoteCategoryProgress(cat);
  });
}

async function loadVotesCount() {
  if (!currentEvent) return;

  const { count, error } = await sb
    .from("votes")
    .select("*", { count: "exact", head: true })
    .eq("event_id", currentEvent.id);

  if (error) {
    console.error(error);
    return;
  }

  $("vote-count").textContent = (count || 0) + " голосов";
}

function collectVoteSelections() {
  const selections = {};
  for (const cat of categoryOrder) {
    const checked = [...document.querySelectorAll(`input[name="${cat}"]:checked`)]
      .map(element => element.value);
    selections[cat] = checked.length === 1 ? [checked[0], checked[0]] : checked;
  }
  return selections;
}

function renderVoteConfirmation(selections, nickname) {
  const backdrop = document.createElement("div");
  backdrop.className = "vote-confirm-backdrop";
  backdrop.innerHTML = `
    <section class="vote-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="vote-confirm-title">
      <div class="vote-confirm-kicker">AMS2 / RACE NIGHT</div>
      <div class="vote-confirm-mark" aria-hidden="true">✓</div>
      <h2 id="vote-confirm-title">Проверь свой выбор</h2>
      <p class="vote-confirm-intro">Голос будет отправлен от имени <strong>${escapeHtml(nickname)}</strong>.</p>
      <div class="vote-confirm-list">
        ${categoryOrder.map(cat => {
          const ids = selections[cat] || [];
          const unique = [...new Set(ids)];
          const rows = unique.length
            ? unique.map(id => {
                const count = ids.filter(value => value === id).length;
                const layout = cat === "track" ? trackLayoutSvg(optionLabel(id)) : "";
                return `<div class="vote-confirm-value"><strong>${escapeHtml(optionLabel(id))}</strong>${layout}${count > 1 ? '<small>×2 голоса</small>' : ""}</div>`;
              }).join("")
            : '<div class="vote-confirm-empty">Не выбрано</div>';
          return `<div class="vote-confirm-category"><span>${labels[cat]}</span><div>${rows}</div></div>`;
        }).join("")}
      </div>
      <div class="vote-confirm-actions">
        <button type="button" class="vote-confirm-edit">Изменить выбор</button>
        <button type="button" class="vote-confirm-submit">Подтвердить</button>
      </div>
    </section>
  `;
  document.body.appendChild(backdrop);
  document.body.classList.add("vote-confirm-open");
  return new Promise(resolve => {
    const finish = value => {
      document.removeEventListener("keydown", onKey);
      document.body.classList.remove("vote-confirm-open");
      backdrop.classList.add("is-closing");
      setTimeout(() => backdrop.remove(), 160);
      resolve(value);
    };
    const onKey = event => {
      if (event.key === "Escape") finish(false);
      if (event.key === "Enter") finish(true);
    };
    backdrop.querySelector(".vote-confirm-edit").addEventListener("click", () => finish(false));
    backdrop.querySelector(".vote-confirm-submit").addEventListener("click", () => finish(true));
    backdrop.addEventListener("click", event => {
      if (event.target === backdrop) finish(false);
    });
    document.addEventListener("keydown", onKey);
    backdrop.querySelector(".vote-confirm-submit").focus();
  });
}

async function sendVote(selections, nickname, button) {
  button.disabled = true;
  button.classList.remove("vote-success");
  button.classList.add("vote-loading");
  button.innerHTML = '<span class="vote-spinner" aria-hidden="true"></span><span>Отправляем голос…</span>';

  const resetVoteButton = () => {
    button.classList.remove("vote-loading", "vote-success");
    button.innerHTML = "Отдать голос";
    button.disabled = !isOpen;
  };

  const { data: existing, error: checkError } = await sb
    .from("votes")
    .select("nickname")
    .eq("event_id", currentEvent.id)
    .ilike("nickname", nickname)
    .limit(1);

  if (checkError) {
    resetVoteButton();
    showNotice("Не удалось проверить голос: " + checkError.message);
    return;
  }

  if (existing?.length) {
    resetVoteButton();
    showNotice("Вы уже проголосовали. Повторно голосовать нельзя.");
    return;
  }

  const { error } = await sb.from("votes").insert({
    event_id: currentEvent.id,
    nickname,
    selections
  });

  if (error) {
    resetVoteButton();
    if (error.code === "23505") {
      showNotice("Вы уже проголосовали. Повторно голосовать нельзя.");
    } else {
      showNotice("Не удалось сохранить голос: " + error.message);
    }
    return;
  }

  document.querySelectorAll("#vote-categories input").forEach(input => input.disabled = true);
  $("nickname").disabled = true;
  button.classList.remove("vote-loading");
  button.classList.add("vote-success");
  button.innerHTML = '<svg class="vote-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg><span>Голос учтён</span>';

  await new Promise(resolve => setTimeout(resolve, 850));
  await loadVotesCount();
  await loadVoteStats();
  tab("result");
  showNotice("Голос сохранён.");
}

$("submit-vote").onclick = async () => {
  if (!currentEvent || !isOpen) return;

  const button = $("submit-vote");
  const nickname = $("nickname").value.trim();
  if (!nickname) {
    showNotice("Введи ник");
    return;
  }

  const selections = collectVoteSelections();
  if (!categoryOrder.some(cat => selections[cat].length > 0)) {
    showNotice("Выбери хотя бы один вариант.");
    return;
  }

  const confirmed = await renderVoteConfirmation(selections, nickname);
  if (!confirmed) return;
  await sendVote(selections, nickname, button);
};

$("login").onclick = async () => {
  if (!sb) {
    msg("login-message", "Сначала настрой Supabase");
    return;
  }

  const { data, error } = await sb.auth.signInWithPassword({
    email: $("admin-email").value,
    password: $("admin-password").value
  });

  if (error) {
    msg("login-message", error.message);
    return;
  }

  currentUser = data.user;
  await loadAdmin();

  if (isAdmin) tab("admin");
};

$("logout").onclick = async () => {
  await sb.auth.signOut();

  currentUser = null;
  isAdmin = false;

  $("admin-panel").classList.add("hidden");
  $("login-panel").classList.remove("hidden");

  tab("records");
  applyEventView();
};

async function loadAdmin() {
  if (!currentUser) return;

  installExtraStyles();

  const { data: profile, error } = await sb
    .from("admin_users")
    .select("user_id")
    .eq("user_id", currentUser.id)
    .maybeSingle();

  if (error) {
    msg("login-message", error.message);
    return;
  }

  if (!profile) {
    isAdmin = false;
    msg("login-message", "У этого аккаунта нет прав администратора.");

    await sb.auth.signOut();
    currentUser = null;

    $("admin-panel").classList.add("hidden");
    $("login-panel").classList.remove("hidden");

    applyEventView();
    return;
  }

  isAdmin = true;
  adminLoaded = true;

  $("login-panel").classList.add("hidden");
  $("admin-panel").classList.remove("hidden");

  $("admin-event-summary").textContent = currentEvent
    ? "Активный вечер: " + currentEvent.title + " · " + formatEventDate(currentEvent.created_at)
    : "Сейчас нет активного вечера. Создай новый, когда будете готовы.";
  $("toggle-event").classList.toggle("hidden", !currentEvent);
  $("draw").classList.toggle("hidden", !currentEvent);
  $("manual-races").classList.toggle("hidden", !currentEvent);
  $("manual-races").onclick = saveManualRaces;
  $("finish-event").classList.toggle("hidden", !currentEvent);
  $("toggle-event").textContent = isOpen ? "Закрыть голосование" : "Открыть голосование";

  renderAdminOptions();
  ensureAdminVotersPanel();
  ensureAdminResultsPanel();
  setupAdminAccordions();
  installNewEventButton();

  if (currentEvent) await loadAdminVoters();
  await loadHistory();

  await loadGT3Records();
  await renderGT3EntryForms();

  applyEventView();
}

function collapseAdminPanel(panelId, title) {
  const panel = $(panelId);
  if (!panel || panel.tagName === "DETAILS") return;

  const details = document.createElement("details");
  details.id = panel.id;
  details.className = "panel admin-accordion";
  const summary = document.createElement("summary");
  summary.className = "admin-accordion-summary";
  const titleEl = document.createElement("span");
  titleEl.className = "admin-accordion-title";
  titleEl.textContent = title;
  summary.appendChild(titleEl);

  const heading = panel.querySelector(":scope > h2") || panel.querySelector(".row h2");
  if (heading) heading.remove();

  const content = document.createElement("div");
  content.className = "admin-accordion-content";
  while (panel.firstChild) content.appendChild(panel.firstChild);

  details.append(summary, content);
  panel.replaceWith(details);
}

function setupAdminAccordions() {
  collapseAdminPanel("admin-management-panel", "Управление вечером");
  collapseAdminPanel("gt3-entry-panel", "Хот-лапы текущего вечера");
  collapseAdminPanel("admin-voters-panel", "Участники текущего вечера");
  collapseAdminPanel("admin-results-panel", "Результаты жеребьёвки");
  collapseAdminPanel("admin-history-panel", "История и обслуживание");
}

function carClassIdentity(label) {
  const value = String(label || "").toLowerCase();
  if (/^f1\b|formula\s*1|formula one/.test(value)) return { code: "F1", tone: "f1", hint: "Formula 1" };
  if (value.includes("group c")) return { code: "C", tone: "group-c", hint: "Прототипы" };
  if (value.includes("stock car") || value.includes("nascar")) return { code: "N", tone: "nascar", hint: "NASCAR" };
  if (value.includes("gt classics") || value.includes("туринг")) return { code: "70s", tone: "gt-classics", hint: "Туринги 70-х" };
  if (value === "gt1" || value.startsWith("gt1 ")) return { code: "GT1", tone: "gt1", hint: "Gran Turismo" };
  if (value === "lmp" || value.startsWith("lmp ")) return { code: "LMP", tone: "lmp", hint: "Прототипы" };
  if (value === "gt3" || value.startsWith("gt3 ")) return { code: "GT3", tone: "gt3", hint: "Gran Turismo" };
  if (value === "gt4" || value.startsWith("gt4 ")) return { code: "GT4", tone: "gt4", hint: "Gran Turismo" };
  return { code: "CAR", tone: "generic", hint: "Класс автомобилей" };
}

function carClassEmblemContent(identity) {
  if (identity?.tone === "f1") return `<svg class="f1-car-icon" viewBox="0 0 48 32" aria-hidden="true" focusable="false"><path d="M18 3h12l2 5 4 3 3 5-2 3-5-2-3 3h-8l-3-3-5 2-2-3 3-5 4-3z M18 3h-7v4h9m10-4h7v4h-9M21 17l-3 6h12l-3-6M18 23l-5 5h22l-5-5M13 11H7v7h8m20-7h6v7h-8" /></svg>`;
  return escapeHtml(identity?.code || "CAR");
}

function renderAdminOptions() {
  $("admin-categories").innerHTML = categoryOrder.map(cat => {
    const icon = categoryIcons[cat] || "•";
    const items = categories.filter(option => option.category === cat);
    const activeCount = items.filter(option => option.active).length;
    return `<details class="panel admin-accordion admin-category-panel">
      <summary class="admin-accordion-summary">
        <span class="admin-accordion-title"><span class="category-icon">${icon}</span>${labels[cat]}</span>
        <span class="admin-accordion-meta">${activeCount}/${items.length} активно</span>
      </summary>
      <div class="admin-accordion-content">
        <div class="admin-add-row"><input id="new-${cat}" maxlength="80" placeholder="Новый вариант"><button class="btn primary" data-add="${cat}">Добавить</button></div>
        <div class="options admin-options">${items.map(option=>`
          <div class="option admin-option ${option.active?"":"disabled-option"}"><input type="checkbox" data-toggle-option="${option.id}" ${option.active?"checked":""} title="Активность варианта"><span class="admin-option-label">${escapeHtml(option.label)}<small>${option.active?"Активен":"Отключён"}</small></span><button type="button" class="btn danger admin-delete" data-delete-option="${option.id}">×</button></div>
        `).join("")||'<div class="muted">Вариантов пока нет</div>'}</div>
      </div>
    </details>`;
  }).join("");

  document.querySelectorAll("[data-add]").forEach(button => {
    button.onclick = () => addOption(button.dataset.add);
  });

  document.querySelectorAll("[data-toggle-option]").forEach(input => {
    input.onchange = () =>
      setOptionActive(input.dataset.toggleOption, input.checked);
  });

  document.querySelectorAll("[data-delete-option]").forEach(button => {
    button.onclick = () => deleteOption(button.dataset.deleteOption);
  });
}
async function addOption(cat) {
  if (!isAdmin) return;

  const label = $("new-" + cat).value.trim();
  if (!label) return;

  const { error } = await sb
    .from("options")
    .insert({ category: cat, label, active: true });

  if (error) {
    showNotice(error.message);
    return;
  }

  await refreshAdminData();
}

async function setOptionActive(id, active) {
  if (!isAdmin) return;

  const { error } = await sb
    .from("options")
    .update({ active })
    .eq("id", id);

  if (error) {
    showNotice("Не удалось изменить активность: " + error.message);
    return;
  }

  await refreshAdminData();
}

async function deleteOption(id) {
  if (!isAdmin) return;

  const option = categories.find(item => item.id === id);
  if (!option) return;

  if (!await showConfirm(
    `Полностью удалить вариант «${option.label}» из базы?\n\n` +
    "Это действие нельзя отменить. В старых результатах название может перестать отображаться."
  )) return;

  const { error } = await sb.from("options").delete().eq("id", id);

  if (error) {
    showNotice("Не удалось удалить вариант: " + error.message);
    return;
  }

  await refreshAdminData();
  showNotice("Вариант полностью удалён.");
}

async function refreshAdminData() {
  await loadOptions();
  renderAdminOptions();

  if (currentEvent) {
    await loadAdminVoters();
    await loadVotesCount();
    await loadVoteStats();
  }

  await loadGT3Records();
  await renderGT3EntryForms();
}

function ensureAdminVotersPanel() {
  if ($("admin-voters-panel")) return;

  const panel = document.createElement("div");
  panel.className = "panel";
  panel.id = "admin-voters-panel";

  panel.innerHTML = `
    <h2>Участники текущего вечера</h2>
    <div class="hint">
      Список голосовавших, их выборы и время отправки голоса.
      Последние голоса находятся сверху.
    </div>
    <div id="admin-voters-list" class="voter-list"></div>
  `;

  $("admin-categories").insertAdjacentElement("afterend", panel);
}

function ensureAdminResultsPanel() {
  if ($("admin-results-panel")) return;

  const panel = document.createElement("div");
  panel.className = "panel";
  panel.id = "admin-results-panel";

  panel.innerHTML = `
    <h2>Результаты жеребьёвки</h2>
    <div class="hint">
      Удаляет только результаты двух гонок текущего вечера.
      Голоса участников, инфографика и история GT3 сохраняются.
    </div>
    <button class="btn danger" id="clear-results">Удалить результаты</button>
  `;

  $("admin-voters-panel").insertAdjacentElement("afterend", panel);
  $("clear-results").onclick = clearCurrentEventResults;
}

async function clearCurrentEventResults() {
  if (!currentEvent || !isAdmin) return;

  if (!await showConfirm(
    "Удалить результаты жеребьёвки текущего вечера?\n\n" +
    "Голоса участников, инфографика и сохранённая история GT3 останутся."
  )) return;

  const button = $("clear-results");
  if (button) button.disabled = true;

  const { error } = await sb
    .from("events")
    .update({ result: null })
    .eq("id", currentEvent.id);

  if (error) {
    if (button) button.disabled = false;
    showNotice("Не удалось удалить результаты: " + error.message);
    return;
  }

  currentEvent.result = null;

  await loadResult();
  await renderGT3EntryForms();
  applyEventView();

  if (button) button.disabled = false;
  showNotice("Результаты жеребьёвки удалены. История GT3 сохранена.");
}

async function loadAdminVoters() {
  if (!currentEvent || !$("admin-voters-list")) return;

  const { data, error } = await sb
    .from("votes")
    .select("nickname,selections,voted_at")
    .eq("event_id", currentEvent.id)
    .order("voted_at", { ascending: false });

  if (error) {
    $("admin-voters-list").innerHTML =
      `<div class="muted">Ошибка загрузки: ${escapeHtml(error.message)}</div>`;
    return;
  }

  const votes = data || [];

  if (!votes.length) {
    $("admin-voters-list").innerHTML =
      '<div class="muted">Пока никто не проголосовал.</div>';
    return;
  }

  $("admin-voters-list").innerHTML = votes.map(vote => {
    const picks = categoryOrder.map(cat => {
      const ids = normalizedVotes(vote.selections, cat);

      const names = [...new Set(ids)].map(id => {
        const count = ids.filter(value => value === id).length;
        return optionLabel(id) + (count > 1 ? ` ×${count}` : "");
      });

      return `
        <div>
          ${labels[cat]}:
          <strong>${escapeHtml(names.join(", ") || "—")}</strong>
        </div>
      `;
    }).join("");

    return `
      <details class="voter-card">
        <summary class="voter-name">${escapeHtml(vote.nickname)}</summary>
        <div class="voter-details">
          <div class="voter-time">
            Проголосовал: ${escapeHtml(formatVoteTime(vote.voted_at))}
          </div>
          <div class="voter-picks">${picks}</div>
          <div class="voter-actions">
            <button class="btn danger" data-delete-vote="${encodeURIComponent(vote.nickname)}">
              Удалить голос
            </button>
          </div>
        </div>
      </details>
    `;
  }).join("");

  document.querySelectorAll("[data-delete-vote]").forEach(button => {
    button.onclick = () =>
      deleteVote(decodeURIComponent(button.dataset.deleteVote));
  });
}

async function deleteVote(nickname) {
  if (!isAdmin || !await showConfirm(`Удалить голос участника «${nickname}»?`)) return;

  const { error } = await sb
    .from("votes")
    .delete()
    .eq("event_id", currentEvent.id)
    .eq("nickname", nickname);

  if (error) {
    showNotice("Не удалось удалить голос: " + error.message);
    return;
  }

  await loadAdminVoters();
  await loadVotesCount();
  await loadVoteStats();

  showNotice("Голос удалён. Этот ник сможет проголосовать заново.");
}

function formatEventDate(value) {
  if (!value) return "Дата не указана";
  return new Date(value).toLocaleDateString("ru-RU", {
    timeZone: "Asia/Almaty", day: "2-digit", month: "long", year: "numeric"
  });
}

function eventDateInputValue(value = new Date()) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone:"Asia/Almaty", year:"numeric", month:"2-digit", day:"2-digit"
  }).formatToParts(new Date(value));
  const part = type => parts.find(item => item.type === type)?.value || "";
  return part("year") + "-" + part("month") + "-" + part("day");
}

function showEventForm({title = "", date = ""} = {}) {
  return new Promise(resolve => {
    const backdrop = document.createElement("div");
    backdrop.className = "ui-dialog-backdrop";
    const dialog = document.createElement("section");
    dialog.className = "ui-dialog";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.innerHTML = `
      <h2 class="ui-dialog-title">${title ? "Переименовать вечер" : "Новый гоночный вечер"}</h2>
      <form class="event-form">
        <label class="event-form-label" for="event-form-title">Название</label>
        <input id="event-form-title" maxlength="80" required value="${escapeHtml(title)}" placeholder="Например, Гонка 11 декабря">
        <label class="event-form-label" for="event-form-date">Дата вечера</label>
        <input id="event-form-date" type="date" required value="${escapeHtml(date)}">
        <div class="ui-dialog-actions">
          <button class="ui-dialog-btn" type="button" data-cancel>Отмена</button>
          <button class="ui-dialog-btn primary" type="submit">Сохранить</button>
        </div>
      </form>`;
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);
    const finish = value => { backdrop.remove(); resolve(value); };
    dialog.querySelector("[data-cancel]").onclick = () => finish(null);
    backdrop.onclick = event => { if (event.target === backdrop) finish(null); };
    dialog.querySelector("form").onsubmit = event => {
      event.preventDefault();
      const newTitle = dialog.querySelector("#event-form-title").value.trim();
      const newDate = dialog.querySelector("#event-form-date").value;
      if (!newTitle || !newDate) return;
      finish({title:newTitle, date:newDate});
    };
    dialog.querySelector("#event-form-title").focus();
  });
}

function installNewEventButton() {
  if ($("create-new-event")) return;
  const button = document.createElement("button");
  button.id = "create-new-event";
  button.className = "btn primary";
  button.textContent = "＋ Создать новый вечер";
  $("admin-primary-actions")?.prepend(button);
  button.onclick = createNewRaceEvent;
}

async function createNewRaceEvent() {
  if (!isAdmin) return;
  if (currentEvent) {
    showNotice("Сначала заверши текущий вечер. Он появится в истории, после этого можно создать следующий.");
    return;
  }

  const button = $("create-new-event");
  const today = eventDateInputValue();
  const values = await showEventForm({date:today});
  if (!values) return;

  button.disabled = true;
  const eventDate = new Date(values.date + "T12:00:00+05:00").toISOString();
  const {data:newEvent,error} = await sb.from("events").insert({
    title: values.title,
    created_at: eventDate,
    is_current: true,
    voting_open: true,
    result: null
  }).select("*").single();

  if (error) {
    button.disabled = false;
    showNotice("Не удалось создать вечер: " + error.message);
    return;
  }

  currentEvent = newEvent;
  isOpen = true;
  await init();
  showNotice("Новый вечер создан.");
  button.disabled = false;
}

$("finish-event").onclick = async () => {
  if (!isAdmin || !currentEvent) return;
  if (!await showConfirm(
    "Завершить этот гоночный вечер? Он попадёт в историю. Голосование будет закрыто, а результаты и хот-лапы останутся сохранены.",
    {title:"Завершить вечер", confirmText:"Завершить"}
  )) return;

  const {error} = await sb.from("events")
    .update({is_current:false, voting_open:false})
    .eq("id", currentEvent.id)
    .eq("is_current", true);

  if (error) {
    showNotice("Не удалось завершить вечер: " + error.message);
    return;
  }

  currentEvent = null;
  isOpen = false;
  await init();
  tab("admin");
  showNotice("Вечер завершён и сохранён в истории.");
};

async function renameArchivedEvent(eventId) {
  if (!isAdmin) return;
  const {data:event,error:loadError} = await sb.from("events")
    .select("id,title,created_at,is_current").eq("id",eventId).maybeSingle();
  if (loadError || !event) {
    showNotice("Не удалось загрузить вечер для переименования.");
    return;
  }
  if (event.is_current) return;
  const date = eventDateInputValue(event.created_at);
  const values = await showEventForm({title:event.title,date});
  if (!values) return;
  const createdAt = new Date(values.date + "T12:00:00+05:00").toISOString();
  const {error} = await sb.from("events").update({title:values.title,created_at:createdAt}).eq("id",eventId);
  if (error) {
    showNotice("Не удалось обновить вечер: " + error.message);
    return;
  }
  await loadHistory();
  await loadGT3Records();
  showNotice("Название и дата вечера обновлены.");
}

$("toggle-event").onclick = async () => {
  if (!currentEvent || !isAdmin) return;

  const { error } = await sb
    .from("events")
    .update({ voting_open: !isOpen })
    .eq("id", currentEvent.id);

  if (error) {
    showNotice(error.message);
  } else {
    await init();
  }
};

async function playDrawReveal(result) {
  const overlay = document.createElement("div");
  overlay.className = "draw-overlay";
  overlay.innerHTML = `
    <section class="draw-cinema" role="dialog" aria-modal="true" aria-label="Жеребьёвка AMS2">
      <div class="draw-cinema-top">
        <div class="draw-brand"><span class="draw-brand-mark">A</span><span>AMS2 <i>/</i> RACE NIGHT</span></div>
        <div class="draw-live"><span></span> LIVE DRAW</div>
      </div>
      <div class="draw-cinema-heading">Определяем конфигурации</div>
      <div class="draw-cinema-subtitle" id="draw-status">Подготавливаем стартовую решётку</div>
      <div class="draw-race-tabs">
        <div class="draw-race-tab is-active" id="draw-race-tab-0"><small>RACE 01</small><strong>Первая гонка</strong><span>В процессе</span></div>
        <div class="draw-race-tab" id="draw-race-tab-1"><small>RACE 02</small><strong>Вторая гонка</strong><span>Ожидание</span></div>
      </div>
      <div class="draw-machine">
        <div class="draw-machine-label" id="draw-category">ТРАССА</div>
        <div class="draw-drum-window" id="draw-drum-window">
          <div class="draw-drum-list" id="draw-drum-list"></div>
          <div class="draw-drum-selection"></div>
          <div class="draw-drum-edge draw-drum-edge-left"></div>
          <div class="draw-drum-edge draw-drum-edge-right"></div>
        </div>
        <div class="draw-machine-caption" id="draw-picked">Сейчас узнаем, где пройдёт первая гонка</div>
      </div>
      <div class="draw-summary">
        <div class="draw-summary-head"><span>СОБРАННЫЕ КОНФИГУРАЦИИ</span><span id="draw-count">0 / 10</span></div>
        <div class="draw-summary-grid">
          <article class="draw-summary-card" id="draw-summary-0"><div class="draw-summary-title"><b>01</b><span>ПЕРВАЯ ГОНКА</span></div><div class="draw-summary-empty">Ожидает результатов</div></article>
          <article class="draw-summary-card" id="draw-summary-1"><div class="draw-summary-title"><b>02</b><span>ВТОРАЯ ГОНКА</span></div><div class="draw-summary-empty">Ожидает результатов</div></article>
        </div>
      </div>
      <div class="draw-cinema-footer">
        <div class="draw-progress"><span></span></div>
        <button class="draw-skip" type="button">Пропустить анимацию <b>→</b></button>
      </div>
    </section>`;
  document.body.appendChild(overlay);

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    overlay.classList.add("is-closing");
    setTimeout(() => overlay.remove(), 260);
  };
  overlay.querySelector(".draw-skip").onclick = finish;

  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const drumList = overlay.querySelector("#draw-drum-list");
  const picked = overlay.querySelector("#draw-picked");
  const progress = overlay.querySelector(".draw-progress span");
  const total = categoryOrder.length * 2;
  let completed = 0;
  const raceData = [ {}, {} ];

  const renderSummary = race => {
    const card = overlay.querySelector("#draw-summary-" + race);
    const rows = categoryOrder.filter(cat => raceData[race][cat]).map(cat =>
      `<div class="draw-summary-row"><span>${escapeHtml(labels[cat] || cat)}</span><strong>${escapeHtml(raceData[race][cat])}</strong></div>`
    ).join("");
    card.innerHTML = `<div class="draw-summary-title"><b>0${race + 1}</b><span>${race === 0 ? "ПЕРВАЯ ГОНКА" : "ВТОРАЯ ГОНКА"}</span></div>${rows || '<div class="draw-summary-empty">Ожидает результатов</div>'}`;
    card.classList.toggle("has-results", Boolean(rows));
  };

  await delay(reduced ? 20 : 650);

  for (let race = 0; race < 2 && !finished; race++) {
    overlay.querySelectorAll(".draw-race-tab").forEach((tab, index) => {
      tab.classList.toggle("is-active", index === race);
      if (index < race) {
        tab.classList.add("is-complete");
        tab.querySelector("span").textContent = "Готово";
      }
    });
    overlay.querySelector("#draw-status").textContent = race === 0
      ? "Первая гонка · собираем конфигурацию"
      : "Первая гонка определена · начинаем вторую";

    for (const cat of categoryOrder) {
      if (finished) break;
      const values = resultValues(result?.[cat]);
      const finalId = values[race] !== undefined ? values[race] : values[0];
      const finalLabel = finalId !== undefined ? optionLabel(finalId) : "—";
      const pool = categories
        .filter(item => item && item.category === cat && item.active)
        .map(item => ({ id: String(item.id), label: String(item.label || "") }))
        .filter(item => item.label);
      if (!pool.some(item => item.id === String(finalId))) {
        pool.push({ id: String(finalId), label: finalLabel });
      }
      if (!pool.length) pool.push({ id: String(finalId), label: finalLabel });

      overlay.querySelector("#draw-category").textContent = (labels[cat] || cat).toUpperCase();
      overlay.querySelector("#draw-status").textContent = `ГОНКА 0${race + 1} · ${(labels[cat] || cat).toUpperCase()}`;
      picked.classList.remove("is-revealed");
      picked.textContent = cat === "track" ? "Выбираем трассу…" : "Определяем вариант…";

      const winnerIndex = Math.max(0, pool.findIndex(item => item.id === String(finalId)));
      const sequence = Array.from({ length: 9 }, () => pool).flat();
      drumList.innerHTML = sequence.map((item, index) =>
        `<div class="draw-drum-item" data-row="${index}">${escapeHtml(item.label)}</div>`
      ).join("");

      // Measure the actual responsive row and selection window. On phones the
      // CSS uses 58px rows, while desktop uses 64px; a hard-coded 64px made
      // the highlighted drum item drift away from the saved result.
      const rowHeight = drumList.firstElementChild?.getBoundingClientRect().height || 64;
      const selection = overlay.querySelector(".draw-drum-selection");
      const selectionCenter = selection.offsetTop + selection.offsetHeight / 2;
      const rowOffset = rowHeight / 2 - selectionCenter;
      const startIndex = pool.length * 2 + Math.floor(Math.random() * pool.length);
      const targetIndex = pool.length * 7 + winnerIndex;
      const startY = startIndex * rowHeight + rowOffset;
      const targetY = targetIndex * rowHeight + rowOffset;
      drumList.style.transition = "none";
      drumList.style.transform = `translate3d(0,-${startY}px,0)`;
      void drumList.offsetHeight;

      if (!reduced) {
        await delay(100);
        drumList.style.transition = `transform ${cat === "track" ? 2850 : 1850}ms cubic-bezier(.08,.78,.12,1)`;
        drumList.style.transform = `translate3d(0,-${targetY}px,0)`;
        await delay(cat === "track" ? 2950 : 1950);
      } else {
        drumList.style.transform = `translate3d(0,-${targetY}px,0)`;
        await delay(60);
      }
      if (finished) break;

      const winnerRow = drumList.children[targetIndex];
      if (winnerRow) winnerRow.classList.add("is-winner");
      picked.textContent = finalLabel;
      picked.classList.add("is-revealed");
      raceData[race][cat] = finalLabel;
      renderSummary(race);

      completed++;
      progress.style.width = (completed / total * 100) + "%";
      overlay.querySelector("#draw-count").textContent = `${completed} / ${total}`;
      await delay(reduced ? 20 : (cat === "track" ? 500 : 320));
    }
  }

  if (!finished) {
    overlay.querySelectorAll(".draw-race-tab").forEach(tab => {
      tab.classList.remove("is-active");
      tab.classList.add("is-complete");
      tab.querySelector("span").textContent = "Готово";
    });
    overlay.querySelector("#draw-category").textContent = "ЖЕРЕБЬЁВКА ЗАВЕРШЕНА";
    overlay.querySelector("#draw-status").textContent = "Обе стартовые решётки готовы";
    picked.textContent = "Время выходить на трассу";
    picked.classList.add("is-revealed");
    await delay(reduced ? 80 : 1450);
    finish();
  }
}

async function applyRaceRules(result, eventId) {
  if (!result) throw new Error("Результат жеребьёвки не найден.");

  const tracks = resultValues(result.track).slice(0, 2);
  const classes = resultValues(result.car_class).slice(0, 2);
  if (tracks.length < 2 || classes.length < 2) {
    throw new Error("В результате жеребьёвки не хватает данных для двух гонок.");
  }

  const findOption = (category, id) =>
    categories.find(option => option.category === category && String(option.id) === String(id));

  const isNascarClass = id =>
    String(findOption("car_class", id)?.label || "").toLowerCase().includes("stock car pro");

  const isNascarDaytonaTrack = id => {
    const label = String(findOption("track", id)?.label || "").toLowerCase();
    return label.includes("daytona") && label.includes("nascar");
  };

  const nascarOption = categories.find(option =>
    option.category === "car_class" &&
    String(option.label || "").toLowerCase().includes("stock car pro")
  );
  const daytonaOption = categories.find(option => {
    const label = String(option.label || "").toLowerCase();
    return option.category === "track" && label.includes("daytona") && label.includes("nascar");
  });

  if (!nascarOption || !daytonaOption) {
    throw new Error("Не найдены варианты Stock Car Pro (NASCAR) и/или Daytona (NASCAR) в настройках.");
  }

  const { data: votes, error: votesError } = await sb
    .from("votes")
    .select("selections")
    .eq("event_id", eventId);

  if (votesError) throw votesError;

  const weights = { track: new Map(), car_class: new Map() };
  (votes || []).forEach(vote => {
    for (const category of ["track", "car_class"]) {
      const raw = vote.selections?.[category];
      const picks = Array.isArray(raw) ? raw : (raw ? [raw] : []);
      picks.forEach(id => {
        const key = String(id);
        weights[category].set(key, (weights[category].get(key) || 0) + 1);
      });
    }
  });

  const pickAlternative = (category, predicate) => {
    const pool = categories.filter(option =>
      option.category === category && option.active && predicate(option)
    );
    if (!pool.length) {
      throw new Error("Нет активных альтернатив для категории: " + (labels[category] || category));
    }

    const weighted = pool
      .map(option => ({ option, weight: weights[category].get(String(option.id)) || 0 }))
      .filter(item => item.weight > 0);
    const total = weighted.reduce((sum, item) => sum + item.weight, 0);

    if (total > 0) {
      let ticket = Math.random() * total;
      for (const item of weighted) {
        ticket -= item.weight;
        if (ticket < 0) return String(item.option.id);
      }
      return String(weighted[weighted.length - 1].option.id);
    }

    return String(pool[Math.floor(Math.random() * pool.length)].id);
  };

  const forcedRace1 = isNascarDaytonaTrack(tracks[0]) || isNascarClass(classes[0]);
  const forcedRace2 = isNascarDaytonaTrack(tracks[1]) || isNascarClass(classes[1]);

  if (forcedRace1) {
    tracks[0] = String(daytonaOption.id);
    classes[0] = String(nascarOption.id);
  }
  if (forcedRace2) {
    tracks[1] = String(daytonaOption.id);
    classes[1] = String(nascarOption.id);
  }

  if (forcedRace1 && forcedRace2) {
    // Both races became NASCAR; keep Race 1 as NASCAR and make Race 2 a different combo.
    if (isNascarClass(classes[1])) {
      classes[1] = pickAlternative("car_class", option =>
        !String(option.label || "").toLowerCase().includes("stock car pro")
      );
    }
    if (isNascarDaytonaTrack(tracks[1])) {
      tracks[1] = pickAlternative("track", option => {
        const label = String(option.label || "").toLowerCase();
        return !(label.includes("daytona") && label.includes("nascar"));
      });
    }
  } else if (!forcedRace1 && !forcedRace2 && String(classes[0]) === String(classes[1])) {
    classes[1] = pickAlternative("car_class", option =>
      String(option.id) !== String(classes[0])
    );
    if (isNascarClass(classes[1])) tracks[1] = String(daytonaOption.id);
  }

  if (String(classes[0]) === String(classes[1])) {
    throw new Error("Не удалось подобрать разные классы для двух гонок. Проверь активные классы автомобилей.");
  }

  return { ...result, track: tracks, car_class: classes };
}


function showManualRaceEditor() {
 return new Promise(resolve => {
  const activeOptions = Object.fromEntries(categoryOrder.map(category => [category,categories.filter(option => option.category === category && option.active)]));
  const missing = categoryOrder.filter(category => !activeOptions[category].length);
  if (missing.length) { showNotice("Нет активных вариантов: " + missing.map(category => labels[category]).join(", ")); resolve(null); return; }
  const existing = currentEvent?.result || {};
  const backdrop = document.createElement("div"); backdrop.className = "ui-dialog-backdrop manual-race-backdrop";
  const dialog = document.createElement("section"); dialog.className = "ui-dialog manual-race-dialog";
  dialog.setAttribute("role","dialog"); dialog.setAttribute("aria-modal","true");
  const selectMarkup = (category,raceIndex) => {
   const options = activeOptions[category]; const previous = resultValues(existing[category])[raceIndex];
   const gt3 = options.find(option => option.label.toUpperCase().includes("GT3"));
   const preferred = previous && options.some(option => String(option.id) === String(previous)) ? String(previous) : (category === "car_class" ? String(gt3?.id ?? options[0].id) : String(options[0].id));
   return `<label class="manual-race-field"><span>${labels[category]}</span><select name="${category}-${raceIndex}" required>${options.map(option => `<option value="${escapeHtml(option.id)}" ${String(option.id) === preferred ? "selected" : ""}>${escapeHtml(option.label)}</option>`).join("")}</select></label>`;
  };
  dialog.innerHTML = `<div class="manual-race-kicker">AMS2 / RACE NIGHT</div><h2 class="ui-dialog-title">Настройка гонок вручную</h2><p class="ui-dialog-message">Выберите все условия самостоятельно. Для обеих гонок можно задать одинаковый класс и трассу.</p><form class="manual-race-form"><div class="manual-race-grid">${[0,1].map(index => `<section class="manual-race-section"><div class="manual-race-section-title"><span>RACE 0${index+1}</span><strong>${index===0?"Первая гонка":"Вторая гонка"}</strong></div>${categoryOrder.map(category => selectMarkup(category,index)).join("")}</section>`).join("")}</div><div class="ui-dialog-actions"><button class="ui-dialog-btn" type="button" data-cancel>Отмена</button><button class="ui-dialog-btn primary" type="submit">Сохранить условия</button></div></form>`;
  backdrop.appendChild(dialog); document.body.appendChild(backdrop);
  const finish = value => { document.removeEventListener("keydown",onKey); backdrop.remove(); resolve(value); };
  const onKey = event => { if(event.key==="Escape") finish(null); }; document.addEventListener("keydown",onKey);
  dialog.querySelector("[data-cancel]").onclick=()=>finish(null);
  backdrop.onclick=event=>{if(event.target===backdrop)finish(null);};
  dialog.querySelector("form").onsubmit=event=>{event.preventDefault();const result={};categoryOrder.forEach(category=>{result[category]=[0,1].map(index=>dialog.querySelector('[name="'+category+'-'+index+'"]').value);});finish(result);};
  dialog.querySelector("select")?.focus();
 });
}
async function saveManualRaces() {
 if(!currentEvent||!isAdmin)return;
 const result=await showManualRaceEditor(); if(!result)return;
 const button=$("manual-races"); if(button){button.disabled=true;button.textContent="Сохраняем условия…";}
 const {error}=await sb.from("events").update({result,voting_open:false}).eq("id",currentEvent.id);
 if(error){if(button){button.disabled=false;button.textContent="Задать гонки вручную";}showNotice("Не удалось сохранить условия: "+error.message);return;}
 currentEvent.result=result;isOpen=false;$("event-state").textContent="Условия заданы вручную";$("toggle-event").textContent="Открыть голосование";
 await loadResult();await renderGT3EntryForms();await playDrawReveal(result);tab("result");
 if(button){button.disabled=false;button.textContent="Задать гонки вручную";}
 showNotice("Условия обеих гонок сохранены. Голосование закрыто.");
}
$("draw").onclick = async () => {
  if (!currentEvent || !isAdmin) return;

  if (!await showConfirm("Закрыть голосование и провести жеребьёвку для двух гонок?")) {
    return;
  }

  const button = $("draw");
  button.disabled = true;
  button.textContent = "Проводим жеребьёвку…";

  const { error } = await sb.rpc("draw_weighted", {
    p_event_id: currentEvent.id
  });

  if (error) {
    button.disabled = false;
    button.textContent = "Провести weighted-жеребьёвку";
    showNotice(error.message);
    return;
  }

  await init();

  try {
    const adjustedResult = await applyRaceRules(currentEvent?.result, currentEvent.id);
    const { error: saveRulesError } = await sb
      .from("events")
      .update({ result: adjustedResult })
      .eq("id", currentEvent.id);

    if (saveRulesError) throw saveRulesError;

    currentEvent.result = adjustedResult;
    await loadResult();
  } catch (ruleError) {
    console.error("Race rules error:", ruleError);
    showNotice("Не удалось применить новые правила: " + (ruleError.message || "неизвестная ошибка"));
  }

  await playDrawReveal(currentEvent?.result);
  tab("result");

  button.disabled = false;
  button.textContent = "Провести weighted-жеребьёвку";
};

$("reset-votes").onclick = async () => {
  if (!currentEvent || !isAdmin) return;
  if (!await showConfirm("Удалить все голоса текущего вечера?")) return;

  const { error } = await sb
    .from("votes")
    .delete()
    .eq("event_id", currentEvent.id);

  if (error) {
    showNotice(error.message);
  } else {
    await loadVotesCount();
    await loadVoteStats();
    await loadAdminVoters();
    showNotice("Голоса удалены");
  }
};

// GT3: загрузка гонок и отдельных кругов.
async function loadGT3Records() {
  if (!sb) return;

  const container = $("gt3-records-content");

  const [racesResponse, lapsResponse, eventsResponse] = await Promise.all([
    sb.from("gt3_race_results")
      .select("id,event_id,race_number,track_name,created_at")
      .order("created_at", { ascending: false }),

    sb.from("gt3_laps")
      .select("id,race_result_id,driver_name,lap_ms,car_name,created_at")
      .order("lap_ms", { ascending: true }),

    sb.from("events")
      .select("id,title,created_at,result")
  ]);

  const error = racesResponse.error || lapsResponse.error || eventsResponse.error;

  if (error) {
    console.error("Ошибка загрузки GT3-истории", error);

    if (container) {
      container.innerHTML =
        `<div class="record-empty">Не удалось загрузить историю GT3: ${escapeHtml(error.message)}</div>`;
    }
    return;
  }

  gt3Races = racesResponse.data || [];
  gt3Laps = lapsResponse.data || [];
  gt3Events = eventsResponse.data || [];
  lastRecordsLoadedAt = Date.now();

  renderGT3Records();

  if (isAdmin) {
    renderGT3AdminHistory();
    await renderGT3EntryForms();
  }
}

function sortedGT3Races() {
  return [...gt3Races].sort((a, b) => {
    const eventA = gt3Events.find(event => event.id === a.event_id);
    const eventB = gt3Events.find(event => event.id === b.event_id);

    return new Date(eventB?.created_at || b.created_at) -
      new Date(eventA?.created_at || a.created_at);
  });
}


function raceClassName(race) {
  const event = gt3Events.find(item => item.id === race.event_id);
  const classValues = resultValues(event?.result?.car_class);
  const classId = classValues[(Number(race.race_number) || 1) - 1] ?? classValues[0];
  // Legacy records were GT3-only; keep them visible if an old event has no saved result.
  return classId ? optionLabel(classId) : "GT3";
}

function raceWeatherName(race) {
  const event = gt3Events.find(item => item.id === race.event_id);
  const weatherValues = resultValues(event?.result?.weather);
  const weatherId = weatherValues[(Number(race.race_number) || 1) - 1] ?? weatherValues[0];
  if (!weatherId) return "Не указана";

  // One archived result references a removed weather option; preserve its readable label.
  if (String(weatherId) === "2a0e61a1-6337-4d3b-a5fa-c972990ef755") return "Ясно";

  return optionLabel(weatherId);
}

function normalizeRecordClass(value) {
  return String(value || "").trim().toLocaleLowerCase("ru-RU");
}

function recordDriverColor(name) {
  const palette = ["#f2a36f","#79c7b5","#91b8f0","#d49be8","#e6c46f","#e58d9d","#8dc6df","#b2d68b","#c4a7f2","#e3a77e"];
  const key = String(name || "").trim().toLocaleLowerCase("ru-RU");
  let hash = 0;
  for (let index = 0; index < key.length; index++) {
    hash = ((hash << 5) - hash + key.charCodeAt(index)) | 0;
  }
  return palette[Math.abs(hash) % palette.length];
}

function renderGT3Records() {
  const container = $("gt3-records-content");
  if (!container) return;

  const allClasses = selectedRecordClass === "Все классы";
  const allWeather = selectedRecordWeather === "Все условия";
  const matchesClass = race => allClasses ||
    normalizeRecordClass(raceClassName(race)) === normalizeRecordClass(selectedRecordClass);
  const matchesWeather = race => allWeather ||
    normalizeRecordClass(raceWeatherName(race)) === normalizeRecordClass(selectedRecordWeather);
  const classRaces = gt3Races.filter(race => matchesClass(race) && matchesWeather(race));
  const bestByTrackAndClass = new Map();

  classRaces.forEach(race => {
    const className = raceClassName(race);
    const weatherName = raceWeatherName(race);
    const key = String(race.track_name || "").trim().toLowerCase() + "::" + normalizeRecordClass(className) + "::" + normalizeRecordClass(weatherName);
    getRaceLaps(race.id).forEach(lap => {
      const previous = bestByTrackAndClass.get(key);
      if (!previous || lap.lap_ms < previous.lap_ms) {
        bestByTrackAndClass.set(key, { ...lap, track_name: race.track_name, class_name: className, weather_name: weatherName });
      }
    });
  });

  const bestRecords = [...bestByTrackAndClass.values()].sort((a,b) => {
    const key = recordsSort.key;
    let comparison = 0;
    if (key === "lap_ms") comparison = Number(a.lap_ms) - Number(b.lap_ms);
    else if (key === "class_name") comparison = a.class_name.localeCompare(b.class_name,"ru");
    else comparison = String(a[key] ?? "").localeCompare(String(b[key] ?? ""),"ru",{numeric:true,sensitivity:"base"});
    if (!comparison) comparison = a.track_name.localeCompare(b.track_name,"ru") || a.lap_ms-b.lap_ms;
    return comparison * (recordsSort.direction === "desc" ? -1 : 1);
  });
  const history = sortedGT3Races().filter(race => matchesClass(race) && matchesWeather(race));
  const lapCount = classRaces.reduce((sum,race) => sum + getRaceLaps(race.id).length,0);
  const filterClasses = ["Все классы", ...recordClasses];
  const weatherOptions = ["Все условия", ...new Set(gt3Races.map(raceWeatherName).filter(name => name !== "Не указана"))];
  if (gt3Races.some(race => raceWeatherName(race) === "Не указана")) weatherOptions.push("Не указана");
  const selectedLabel = allClasses ? "Все классы" : selectedRecordClass;

  container.innerHTML = `
    <div class="record-class-select-wrap">
      <label class="record-class-select-label" for="record-class-select">Класс автомобиля</label>
      <select id="record-class-select" class="record-class-select" aria-label="Выбрать класс автомобиля">
        ${filterClasses.map(className => `
          <option value="${escapeHtml(className)}" ${className === selectedRecordClass ? "selected" : ""}>${escapeHtml(className)}</option>
        `).join("")}
      </select>
    </div>
    <div class="record-class-select-wrap">
      <label class="record-class-select-label" for="record-weather-select">Погодные условия</label>
      <select id="record-weather-select" class="record-class-select" aria-label="Фильтр по погоде">
        ${weatherOptions.map(name => `<option value="${escapeHtml(name)}" ${name === selectedRecordWeather ? "selected" : ""}>${escapeHtml(name)}</option>`).join("")}
      </select>
    </div>

    <h3 class="record-section-title">Лучшие хот-лапы · ${escapeHtml(selectedLabel)} · ${escapeHtml(selectedRecordWeather)}</h3>
    ${bestRecords.length ? `
      <div class="records-table-wrap">
        <table class="records-table">
          <colgroup><col style="width:23%"><col style="width:10%"><col style="width:17%"><col style="width:17%"><col style="width:17%"><col style="width:16%"></colgroup>
          <thead><tr>
            ${[["track_name","Трасса"],["class_name","Класс"],["weather_name","Погода"],["driver_name","Пилот"],["car_name","Авто"],["lap_ms","Время"]].map(([key,label]) => `<th><button type="button" class="records-sort-button" data-record-sort="${key}" aria-label="Сортировать по столбцу ${label}" aria-sort="${recordsSort.key===key?(recordsSort.direction==="asc"?"ascending":"descending"):"none"}">${label}${recordsSort.key===key?`<span aria-hidden="true">${recordsSort.direction==="asc"?"↑":"↓"}</span>`:""}</button></th>`).join("")}
          </tr></thead>
          <tbody>
            ${bestRecords.map((record,index) => `
              <tr class="record-row ${index % 2 ? "record-row-alt" : "record-row-base"}">
                <td class="record-track-cell">${escapeHtml(record.track_name)}</td>
                <td class="record-class-cell"><span class="car-class-emblem ${carClassIdentity(record.class_name).tone}" title="${escapeHtml(record.class_name)}" aria-label="${escapeHtml(record.class_name)}">${carClassEmblemContent(carClassIdentity(record.class_name))}</span></td>
                <td>${escapeHtml(record.weather_name)}</td>
                <td><span class="record-driver-name" style="--driver-color:${recordDriverColor(record.driver_name)}">${escapeHtml(record.driver_name)}</span></td>
                <td>${escapeHtml(record.car_name || "—")}</td>
                <td class="records-time"><span class="record-time-value">${formatLapTime(record.lap_ms)}</span></td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    ` : `<div class="record-empty">${allClasses ? "Хот-лапы пока не добавлены." : "Для класса «" + escapeHtml(selectedRecordClass) + "» хот-лапы пока не добавлены."}</div>`}

    <details class="record-history-dropdown">
      <summary>
        <span>История гонок</span>
        <span class="record-history-count">${history.length} гонок</span>
      </summary>
      <div class="record-history-dropdown-content">
        ${history.length ? history.map(race => {
          const laps = getRaceLaps(race.id);
          return `
            <div class="gt3-history-card">
              <div class="gt3-history-heading">${escapeHtml(getRaceTitle(race))} · Гонка ${race.race_number}</div>
              <div class="gt3-history-sub">${escapeHtml(getRaceDate(race))} · ${escapeHtml(race.track_name)} · ${escapeHtml(raceClassName(race))} · Погода: ${escapeHtml(raceWeatherName(race))}</div>
              ${laps.length ? `
                <div class="gt3-lap-list">
                  ${laps.map(lap => `
                    <div class="gt3-lap-item">
                      <div class="gt3-lap-main">
                        <div class="gt3-lap-driver">${escapeHtml(lap.driver_name)}</div>
                        <div class="gt3-lap-meta">${escapeHtml(lap.car_name || "Автомобиль не указан")}</div>
                      </div>
                      <div class="gt3-lap-time">${formatLapTime(lap.lap_ms)}</div>
                    </div>
                  `).join("")}
                </div>
              ` : `<div class="hint" style="margin-top:10px">Хот-лапы не внесены.</div>`}
            </div>
          `;
        }).join("") : `<div class="record-empty">История гонок пока пуста.</div>`}
      </div>
    </details>

    <div class="hint" style="margin-top:14px">
      Учтено гонок: ${classRaces.length}. Хот-лапов: ${lapCount}.
    </div>
  `;

  container.querySelector("#record-class-select")?.addEventListener("change",event => {
    selectedRecordClass = event.target.value;
    renderGT3Records();
  });
  container.querySelector("#record-weather-select")?.addEventListener("change",event => {
    selectedRecordWeather = event.target.value;
    renderGT3Records();
  });
  container.querySelectorAll("[data-record-sort]").forEach(button => {
    button.addEventListener("click", () => {
      const key = button.dataset.recordSort;
      if (recordsSort.key === key) recordsSort.direction = recordsSort.direction === "asc" ? "desc" : "asc";
      else recordsSort = { key, direction: "asc" };
      renderGT3Records();
    });
  });
}

async function renderGT3EntryForms() {
  const container = $("gt3-entry-content");
  if (!container || !isAdmin) return;

  if (!currentEvent) {
    container.innerHTML = '<div class="record-empty">Нет активного гоночного вечера.</div>';
    return;
  }

  const result = currentEvent.result;

  if (!result) {
    container.innerHTML = '<div class="record-empty">Сначала проведи жеребьёвку.</div>';
    return;
  }

  const tracks = resultValues(result.track);
  const classes = resultValues(result.car_class);

  const races = [0, 1].map(index => ({
    number: index + 1,
    track: optionLabel(tracks[index] ?? tracks[0] ?? "—"),
    carClass: optionLabel(classes[index] ?? classes[0] ?? "—"),
    isGT3: isGT3Class(classes[index] ?? classes[0])
  }));

  container.innerHTML = races.map(race => {
    const saved = gt3Races.find(item =>
      item.event_id === currentEvent.id &&
      item.race_number === race.number
    );

    const laps = saved ? getRaceLaps(saved.id) : [];

    return `
      <div class="gt3-race-card">
        <h3>Гонка ${race.number} · ${escapeHtml(race.track)}</h3>
        <div class="hint">Класс: ${escapeHtml(race.carClass)}</div>

        <div class="gt3-lap-edit">
          <input id="new-lap-driver-${race.number}" maxlength="50" placeholder="Ник пилота">
          <input id="new-lap-time-${race.number}" maxlength="12" placeholder="Время 1:42.381">
          <input id="new-lap-car-${race.number}" maxlength="80" placeholder="Автомобиль">
        </div>

        <div class="actions">
          <button class="btn primary" data-add-lap="${race.number}">
            Добавить хот-лап
          </button>
        </div>

        ${saved && laps.length ? `
          <div class="record-section-title">Круги этой гонки (${laps.length})</div>
          <div class="gt3-lap-list">
            ${laps.map(lap => `
              <div class="gt3-lap-item">
                <div class="gt3-lap-main">
                  <div class="gt3-lap-driver">${escapeHtml(lap.driver_name)}</div>
                  <div class="gt3-lap-meta">${escapeHtml(lap.car_name || "Автомобиль не указан")}</div>
                  <div class="gt3-lap-time">${formatLapTime(lap.lap_ms)}</div>
                </div>
                <div class="record-actions">
                  <button class="btn" data-edit-lap="${lap.id}">Изменить</button>
                  <button class="btn danger" data-delete-lap="${lap.id}">Удалить</button>
                </div>
              </div>
            `).join("")}
          </div>
        ` : `
          <div class="record-empty" style="margin-top:10px">
            Хот-лапы этой гонки пока не добавлены.
          </div>
        `}
      </div>
    `;
  }).join("");

  document.querySelectorAll("[data-add-lap]").forEach(button => {
    button.onclick = () => addGT3Lap(Number(button.dataset.addLap));
  });

  document.querySelectorAll("[data-edit-lap]").forEach(button => {
    button.onclick = () => focusGT3AdminLap(button.dataset.editLap);
  });

  document.querySelectorAll("[data-delete-lap]").forEach(button => {
    button.onclick = () => deleteGT3Lap(button.dataset.deleteLap);
  });
}

async function addGT3Lap(raceNumber) {
  if (!isAdmin || !currentEvent) return;

  const result = currentEvent.result;
  if (!result) {
    showNotice("Сначала проведи жеребьёвку.");
    return;
  }

  const tracks = resultValues(result.track);
  const classes = resultValues(result.car_class);
  const trackName = optionLabel(tracks[raceNumber - 1] ?? tracks[0] ?? "—");
  const driver = $(`new-lap-driver-${raceNumber}`).value.trim();
  const timeText = $(`new-lap-time-${raceNumber}`).value.trim();
  const car = $(`new-lap-car-${raceNumber}`).value.trim();

  if (!driver || !timeText) {
    showNotice("Заполни ник пилота и время круга.");
    return;
  }

  const lapMs = parseLapTime(timeText);
  if (!lapMs) {
    showNotice("Неверный формат времени. Используй формат 1:42.381");
    return;
  }

  const button = document.querySelector(`[data-add-lap="${raceNumber}"]`);
  if (button) button.disabled = true;

  const { data: race, error: raceError } = await sb
    .from("gt3_race_results")
    .upsert({
      event_id: currentEvent.id,
      race_number: raceNumber,
      track_name: trackName
    }, {
      onConflict: "event_id,race_number"
    })
    .select("id")
    .single();

  if (raceError) {
    if (button) button.disabled = false;
    showNotice("Не удалось сохранить гонку: " + raceError.message);
    return;
  }

  const { error } = await sb.from("gt3_laps").insert({
    race_result_id: race.id,
    driver_name: driver,
    lap_ms: lapMs,
    car_name: car
  });

  if (error) {
    if (button) button.disabled = false;
    showNotice("Не удалось добавить хот-лап: " + error.message);
    return;
  }

  await loadGT3Records();
  showNotice("Хот-лап добавлен в историю.");
}

function focusGT3AdminLap(lapId) {
  if (!isAdmin) return;

  tab("gt3-admin");

  setTimeout(() => {
    const field = $(`history-lap-driver-${lapId}`);
    if (field) {
      field.scrollIntoView({ behavior: "smooth", block: "center" });
      field.focus();
    }
  }, 50);
}

async function deleteGT3Lap(lapId) {
  if (!isAdmin) return;

  const lap = gt3Laps.find(item => item.id === lapId);
  if (!lap) return;

  if (!await showConfirm(
    `Удалить хот-лап ${lap.driver_name} — ${formatLapTime(lap.lap_ms)}?\n\nЭто действие нельзя отменить.`
  )) return;

  const { error } = await sb
    .from("gt3_laps")
    .delete()
    .eq("id", lapId);

  if (error) {
    showNotice("Не удалось удалить хот-лап: " + error.message);
    return;
  }

  await loadGT3Records();
  showNotice("Хот-лап удалён. Рекорды пересчитаны.");
}

function renderGT3AdminHistory() {
  const container = $("gt3-admin-history-content");
  if (!container || !isAdmin) return;

  if (!gt3Races.length) {
    container.innerHTML = '<div class="record-empty">История хот-лапов пока пуста.</div>';
    return;
  }

  container.innerHTML = sortedGT3Races().map(race => {
    const laps = getRaceLaps(race.id);

    return `
      <div class="gt3-history-card">
        <div class="gt3-history-heading">
          ${escapeHtml(getRaceTitle(race))} · Гонка ${race.race_number}
        </div>
        <div class="gt3-history-sub">${escapeHtml(getRaceDate(race))}</div>

        <div class="field">
          <label>Трасса</label>
          <input
            id="history-track-${race.id}"
            maxlength="100"
            value="${escapeHtml(race.track_name)}"
          >
        </div>
        <div class="gt3-lap-actions">
          <button class="btn primary" data-save-race-history="${race.id}">
            Сохранить трассу
          </button>
        </div>

        <div class="record-section-title">Хот-лапы (${laps.length})</div>

        ${laps.length ? laps.map(lap => `
          <div class="gt3-history-lap" id="history-lap-card-${lap.id}">
            <div class="gt3-admin-fields">
              <div class="field">
                <label>Пилот</label>
                <input
                  id="history-lap-driver-${lap.id}"
                  maxlength="50"
                  value="${escapeHtml(lap.driver_name)}"
                >
              </div>
              <div class="field">
                <label>Время</label>
                <input
                  id="history-lap-time-${lap.id}"
                  maxlength="12"
                  value="${formatLapTime(lap.lap_ms)}"
                >
              </div>
              <div class="field">
                <label>Автомобиль</label>
                <input
                  id="history-lap-car-${lap.id}"
                  maxlength="80"
                  value="${escapeHtml(lap.car_name || "")}"
                >
              </div>
            </div>
            <div class="gt3-lap-actions">
              <button class="btn primary" data-save-history-lap="${lap.id}">
                Сохранить круг
              </button>
              <button class="btn danger" data-delete-history-lap="${lap.id}">
                Удалить круг
              </button>
            </div>
          </div>
        `).join("") : `
          <div class="hint">В этой гонке пока нет хот-лапов.</div>
        `}

        <div class="gt3-admin-add">
          <h4>Добавить круг в эту гонку</h4>
          <div class="gt3-lap-edit">
            <input id="history-new-driver-${race.id}" maxlength="50" placeholder="Ник пилота">
            <input id="history-new-time-${race.id}" maxlength="12" placeholder="Время 1:42.381">
            <input id="history-new-car-${race.id}" maxlength="80" placeholder="Автомобиль">
          </div>
          <div class="gt3-lap-actions">
            <button class="btn primary" data-add-history-lap="${race.id}">
              Добавить круг
            </button>
          </div>
        </div>
      </div>
    `;
  }).join("");

  document.querySelectorAll("[data-save-race-history]").forEach(button => {
    button.onclick = () => updateGT3RaceHistory(button.dataset.saveRaceHistory);
  });

  document.querySelectorAll("[data-save-history-lap]").forEach(button => {
    button.onclick = () => updateGT3LapHistory(button.dataset.saveHistoryLap);
  });

  document.querySelectorAll("[data-delete-history-lap]").forEach(button => {
    button.onclick = () => deleteGT3Lap(button.dataset.deleteHistoryLap);
  });

  document.querySelectorAll("[data-add-history-lap]").forEach(button => {
    button.onclick = () => addHistoricalGT3Lap(button.dataset.addHistoryLap);
  });
}

async function updateGT3RaceHistory(raceId) {
  if (!isAdmin) return;

  const trackName = $(`history-track-${raceId}`).value.trim();
  if (!trackName) {
    showNotice("Укажи название трассы.");
    return;
  }

  const { error } = await sb
    .from("gt3_race_results")
    .update({ track_name: trackName })
    .eq("id", raceId);

  if (error) {
    showNotice("Не удалось обновить трассу: " + error.message);
    return;
  }

  await loadGT3Records();
  showNotice("Трасса обновлена. Рекорды пересчитаны.");
}

async function updateGT3LapHistory(lapId) {
  if (!isAdmin) return;

  const driver = $(`history-lap-driver-${lapId}`).value.trim();
  const timeText = $(`history-lap-time-${lapId}`).value.trim();
  const car = $(`history-lap-car-${lapId}`).value.trim();
  const lapMs = parseLapTime(timeText);

  if (!driver || !lapMs) {
    showNotice("Проверь имя пилота и формат времени.");
    return;
  }

  const { error } = await sb
    .from("gt3_laps")
    .update({
      driver_name: driver,
      lap_ms: lapMs,
      car_name: car
    })
    .eq("id", lapId);

  if (error) {
    showNotice("Не удалось обновить круг: " + error.message);
    return;
  }

  await loadGT3Records();
  showNotice("Хот-лап обновлён. Рекорды пересчитаны.");
}

async function addHistoricalGT3Lap(raceId) {
  if (!isAdmin) return;

  const driver = $(`history-new-driver-${raceId}`).value.trim();
  const timeText = $(`history-new-time-${raceId}`).value.trim();
  const car = $(`history-new-car-${raceId}`).value.trim();
  const lapMs = parseLapTime(timeText);

  if (!driver || !lapMs) {
    showNotice("Заполни ник пилота и корректное время круга.");
    return;
  }

  const { error } = await sb.from("gt3_laps").insert({
    race_result_id: raceId,
    driver_name: driver,
    lap_ms: lapMs,
    car_name: car
  });

  if (error) {
    showNotice("Не удалось добавить круг: " + error.message);
    return;
  }

  await loadGT3Records();
  showNotice("Круг добавлен в историю.");
}

async function loadResult() {
  if (!currentEvent) return;

  const { data, error } = await sb
    .from("events")
    .select("result")
    .eq("id", currentEvent.id)
    .single();

  if (error) {
    console.error(error);
    return;
  }

  const result = data?.result;
  currentEvent.result = result || null;

  if (!result) {
    $("result-card").innerHTML = `
      <div class="eyebrow">RACE RANDOMIZER</div>
      <h2>Ждём жеребьёвку</h2>
      <p>Результат появится после выбора администратора.</p>
    `;
    return;
  }

  const tracks = resultValues(result.track);
  const classes = resultValues(result.car_class);
  const weather = resultValues(result.weather);
  const timeOfDay = resultValues(result.time_of_day);
  const damage = resultValues(result.damage);

  $("result-card").innerHTML = `
    <div class="eyebrow">RACE NIGHT / RESULTS</div>
    <div class="result-races">
      ${[0, 1].map(index => {
        const trackName = optionLabel(tracks[index] ?? tracks[0] ?? "—");
        const carClass = optionLabel(classes[index] ?? classes[0] ?? "—");
        const weatherName = optionLabel(weather[index] ?? weather[0] ?? "—");
        const timeName = optionLabel(timeOfDay[index] ?? timeOfDay[0] ?? "—");
        const damageName = optionLabel(damage[index] ?? damage[0] ?? "—");
        const record = gt3 ? getBestRecord(trackName, carClass) : null;

        const gt3 = isGT3Class(classes[index] ?? classes[0]);
        const classIdentity = carClassIdentity(carClass);
        const weatherVisual = voteOptionClass("weather", weatherName);
        const timeVisual = voteOptionClass("time_of_day", timeName);
        const damageVisual = voteOptionClass("damage", damageName);
        return `
          <article class="race-result-card">
            <div class="race-result-topline">
              <div class="race-result-number">0${index + 1}</div>
              <div class="race-result-kicker">RACE NIGHT <span>/</span> ${index === 0 ? "FIRST GRID" : "SECOND GRID"}</div>
              <div class="race-result-index">0${index + 1} <span>—</span> 02</div>
            </div>

            <div class="race-result-track-hero">
              <div class="race-result-track-copy">
                <div class="race-result-track-label"><span></span> ТРАССА / CIRCUIT</div>
                <h2 class="race-result-track">${escapeHtml(trackName)}</h2>
                <div class="race-result-track-caption">AMS2 · RACE CONFIGURATION</div>
              </div>
              <div class="race-result-track-map ${trackLayoutSvg(trackName) ? "has-layout" : "no-layout"}">
                ${trackLayoutSvg(trackName) || '<div class="track-map-fallback"><span>AMS</span><small>TRACK MAP</small></div>'}
              </div>
            </div>
            <div class="race-result-class-row">
              <span class="race-result-class-label">КЛАСС АВТОМОБИЛЕЙ</span>
              <span class="race-result-class-badge ${classIdentity.tone}">
                <span class="car-class-emblem ${classIdentity.tone}" aria-hidden="true">${carClassEmblemContent(classIdentity)}</span>
                <span class="race-result-class-copy"><strong>${escapeHtml(carClass)}</strong></span>
              </span>
            </div>

            <div class="race-result-specs">
              <div class="race-result-spec ${weatherVisual}">
                <span class="race-result-spec-icon" aria-hidden="true">🌦️</span>
                <span class="race-result-spec-copy"><small>ПОГОДА</small><strong>${escapeHtml(weatherName)}</strong></span>
              </div>
              <div class="race-result-spec ${timeVisual}">
                <span class="race-result-spec-icon" aria-hidden="true">🌇</span>
                <span class="race-result-spec-copy"><small>ВРЕМЯ СУТОК</small><strong>${escapeHtml(timeName)}</strong></span>
              </div>
              <div class="race-result-spec ${damageVisual}">
                <span class="race-result-spec-icon" aria-hidden="true">🔧</span>
                <span class="race-result-spec-copy"><small>ПОВРЕЖДЕНИЯ</small><strong>${escapeHtml(damageName)}</strong></span>
              </div>
            </div>

            ${gt3 ? `
              <div class="record-highlight race-result-record">
                <div class="record-label">ЛУЧШИЙ КРУГ GT3</div>
                ${record ? `
                  <div class="record-line">
                    <div>
                      <div class="record-driver">
                        ${escapeHtml(record.driver_name)}
                        · ${escapeHtml(record.car_name || "Автомобиль не указан")}
                      </div>
                    </div>
                    <div class="record-time">${formatLapTime(record.lap_ms)}</div>
                  </div>
                ` : `
                  <div class="record-driver" style="margin-top:5px">
                    Рекорд ещё не установлен
                  </div>
                `}
              </div>
            ` : ""}
          </article>
        `;
      }).join("")}
    </div>
    <div class="actions" style="margin-top:16px">
      <button type="button" class="btn primary" id="copy-race-results">Скопировать результаты</button>
    </div>
  `;

  $("copy-race-results")?.addEventListener("click", copyRaceResults);
}

function buildRaceResultsText(result) {
  const fields = [
    ["track", "Трасса"],
    ["car_class", "Класс"],
    ["weather", "Погода"],
    ["time_of_day", "Время суток"],
    ["damage", "Повреждения"]
  ];

  const lines = [currentEvent?.title || "Гоночный вечер AMS2", ""];
  for (let index = 0; index < 2; index++) {
    lines.push(`ГОНКА ${index + 1}`);
    for (const [key, label] of fields) {
      const values = resultValues(result?.[key]);
      const id = values[index] ?? values[0] ?? "—";
      lines.push(`${label}: ${optionLabel(id)}`);
    }
    lines.push("");
  }
  return lines.join("\n").trim();
}

async function copyRaceResults() {
  if (!currentEvent?.result) return;
  const text = buildRaceResultsText(currentEvent.result);
  const button = $("copy-race-results");
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const field = document.createElement("textarea");
      field.value = text;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.appendChild(field);
      field.select();
      const copied = document.execCommand("copy");
      field.remove();
      if (!copied) throw new Error("Буфер обмена недоступен");
    }
    if (button) button.textContent = "Скопировано";
    showNotice("Результаты скопированы");
    setTimeout(() => {
      if (button?.isConnected) button.textContent = "Скопировать результаты";
    }, 1800);
  } catch (error) {
    console.error("Не удалось скопировать результаты", error);
    showNotice("Не удалось скопировать. Проверь разрешение браузера на буфер обмена.");
  }
}

// Статистика голосования с круговыми диаграммами.
async function loadVoteStats() {
  if (!currentEvent) return;

  const { data, error } = await sb
    .from("votes")
    .select("nickname,selections")
    .eq("event_id", currentEvent.id);

  if (error) {
    console.error("Ошибка загрузки статистики", error);
    $("vote-stats-content").innerHTML =
      '<div class="muted">Не удалось загрузить статистику голосов.</div>';
    return;
  }

  lastStatsLoadedAt = Date.now();
  const votes = data || [];

  if (!votes.length) {
    $("vote-stats-content").innerHTML =
      '<div class="muted">Пока никто не проголосовал.</div>';
    return;
  }

  const colors=["#b9f36b","#65b8ff","#d5a6ff","#ffbd69","#64d6c5","#ff8e9e"];
  let chartsHtml="";
  for(const cat of categoryOrder){
    const tally={};votes.forEach(vote=>normalizedVotes(vote.selections,cat).forEach(id=>{tally[id]=(tally[id]||0)+1;}));
    const entries=Object.entries(tally).map(([id,count])=>({id,count,label:optionLabel(id)})).sort((a,b)=>b.count-a.count);
    const total=entries.reduce((sum,item)=>sum+item.count,0);
    const rows=entries.map((item,index)=>{const pct=total?item.count/total*100:0;return `<div class="stats-bar-row"><span class="stats-bar-name">${escapeHtml(item.label)}</span><span class="stats-bar-value">${item.count} · ${pct.toFixed(0)}%</span><div class="stats-bar-track"><div class="stats-bar-fill" style="width:${pct}%;background:${colors[index%colors.length]}"></div></div></div>`;}).join("");
    chartsHtml+=`<div class="stats-bar-card"><h3><span class="category-icon">${categoryIcons[cat]||"•"}</span>${labels[cat]}</h3>${rows||'<div class="muted">Нет голосов</div>'}<div class="hint" style="margin-top:8px">Всего: ${total} голосов</div></div>`;
  }

  const votersHtml = votes.map(vote => {
    const picks = categoryOrder.map(cat => {
      const ids = normalizedVotes(vote.selections, cat);

      const names = [...new Set(ids)].map(id => {
        const count = ids.filter(value => value === id).length;
        return optionLabel(id) + (count > 1 ? ` ×${count}` : "");
      });

      return `
        <div>
          ${labels[cat]}:
          <strong>${escapeHtml(names.join(", ") || "—")}</strong>
        </div>
      `;
    }).join("");

    return `
      <details class="voter-card">
        <summary class="voter-name">${escapeHtml(vote.nickname)}</summary>
        <div class="voter-details">
          <div class="voter-picks">${picks}</div>
        </div>
      </details>
    `;
  }).join("");

  $("vote-stats-content").innerHTML = `
    <div class="hint">
      Участников: ${votes.length}.
      Каждый участник даёт до двух голосов в каждой категории.
    </div>

    <div class="stats-bar-grid">
      ${chartsHtml}
    </div>

    <div class="stats-category">
      <h3>Кто за что проголосовал</h3>
      <div class="voter-list">${votersHtml}</div>
    </div>
  `;
}

// История вечеров с возможностью удаления архивных событий.
async function loadHistory() {
  const historyContainer = $("history");
  if (!historyContainer) return;

  const { data, error } = await sb
    .from("events")
    .select("id,title,result,created_at,is_current")
    .eq("is_current", false)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    console.error(error);
    historyContainer.innerHTML =
      `<div class="muted">Не удалось загрузить историю: ${escapeHtml(error.message)}</div>`;
    return;
  }

  // One-time rename requested for the existing December 11 session.
  const legacyEvent = (data || []).find(event =>
    String(event.title || "").trim().toLowerCase() === "test daytona" &&
    eventDateInputValue(event.created_at) === "2026-12-11"
  );
  if (legacyEvent) {
    const {error:renameError} = await sb.from("events")
      .update({title:"Гонка 11 декабря"}).eq("id",legacyEvent.id).eq("is_current",false);
    if (!renameError) legacyEvent.title = "Гонка 11 декабря";
    else console.error("Не удалось переименовать старый вечер", renameError);
  }

  historyContainer.innerHTML = (data || []).map(event => {
    const tracks = resultValues(event.result?.track);
    const classes = resultValues(event.result?.car_class);
    const getHistoryOptionLabel = (category, id) => {
      const option = categories.find(item =>
        item.category === category && String(item.id) === String(id)
      );
      return option ? option.label : (id == null ? "Не указан" : String(id));
    };

    const raceRows = [0, 1].map(index => {
      const trackId = tracks[index];
      const classId = classes[index];
      if (trackId == null && classId == null) return "";
      const trackName = trackId == null ? "Трасса не указана" : getHistoryOptionLabel("track", trackId);
      const className = classId == null ? "Класс не указан" : getHistoryOptionLabel("car_class", classId);
      return `<small>Гонка ${index + 1}: ${escapeHtml(trackName)} · ${escapeHtml(className)}</small>`;
    }).join("");

    return `
      <div class="event-history-item">
        <div class="event-history-info">
          <strong>${escapeHtml(event.title)}</strong>
          ${event.result ? (raceRows || '<small>Результат без сохранённых данных гонок</small>') : '<small>Без результата</small>'}
          <small>${new Date(event.created_at).toLocaleDateString("ru-RU", {timeZone:"Asia/Almaty"})}</small>
        </div>
        ${isAdmin ? `
          <div class="event-history-actions">
            <button class="btn primary" data-edit-event="${event.id}">Изменить вечер</button>
            <button class="btn danger" data-delete-event="${event.id}">Удалить</button>
          </div>
        ` : ""}
      </div>
    `;
  }).join("") || '<div class="muted">История пока пуста</div>';

  document.querySelectorAll("[data-edit-event]").forEach(button => {
    button.onclick = () => editArchivedEvent(button.dataset.editEvent);
  });
  document.querySelectorAll("[data-delete-event]").forEach(button => {
    button.onclick = () => deleteArchivedEvent(button.dataset.deleteEvent);
  });
}


function showArchivedEventEditor(event) {
  return new Promise(resolve => {
    const backdrop = document.createElement("div");
    backdrop.className = "ui-dialog-backdrop";
    const dialog = document.createElement("section");
    dialog.className = "ui-dialog archived-event-editor";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    const categoriesToEdit = ["track", "car_class", "weather", "time_of_day", "damage"];
    const titles = {track:"Трасса",car_class:"Класс автомобиля",weather:"Погода",time_of_day:"Время суток",damage:"Повреждения"};
    const result = event.result || {};
    const selectMarkup = (category, raceIndex) => {
      const current = resultValues(result[category])[raceIndex] ?? "";
      const options = categories.filter(option => option.category === category).map(option => {
        const selected = String(option.id) === String(current) ? "selected" : "";
        const inactive = option.active ? "" : " · отключён";
        return '<option value="' + escapeHtml(option.id) + '" ' + selected + '>' + escapeHtml(option.label + inactive) + '</option>';
      }).join("");
      return '<label class="archived-edit-field"><span>' + titles[category] + '</span><select data-archived-category="' + category + '" data-archived-race="' + raceIndex + '"><option value="">Не указано</option>' + options + '</select></label>';
    };
    dialog.innerHTML =
      '<h2 class="ui-dialog-title">Редактирование вечера</h2><form class="event-form archived-event-form">' +
      '<label class="event-form-label" for="archived-event-title">Название</label><input id="archived-event-title" maxlength="80" required value="' + escapeHtml(event.title || "") + '">' +
      '<label class="event-form-label" for="archived-event-date">Дата вечера</label><input id="archived-event-date" type="date" required value="' + escapeHtml(eventDateInputValue(event.created_at)) + '">' +
      '<div class="archived-edit-note">Укажи фактические параметры, на которых вы действительно провели каждую гонку. Изменения повлияют на историю и таблицу хот-лапов.</div>' +
      [0,1].map(index => '<section class="archived-edit-race"><h3>Гонка ' + (index + 1) + '</h3><div class="archived-edit-grid">' + categoriesToEdit.map(category => selectMarkup(category,index)).join("") + '</div></section>').join("") +
      '<div class="ui-dialog-actions"><button class="ui-dialog-btn" type="button" data-cancel>Отмена</button><button class="ui-dialog-btn primary" type="submit">Сохранить изменения</button></div></form>';
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);
    const finish = value => { backdrop.remove(); resolve(value); };
    dialog.querySelector("[data-cancel]").onclick = () => finish(null);
    backdrop.onclick = e => { if (e.target === backdrop) finish(null); };
    dialog.querySelector("form").onsubmit = e => {
      e.preventDefault();
      const values = {title:dialog.querySelector("#archived-event-title").value.trim(),date:dialog.querySelector("#archived-event-date").value,result:{}};
      if (!values.title || !values.date) return;
      categoriesToEdit.forEach(category => {
        values.result[category] = [0,1].map(index => dialog.querySelector('[data-archived-category="' + category + '"][data-archived-race="' + index + '"]').value || null);
      });
      finish(values);
    };
    dialog.querySelector("#archived-event-title").focus();
  });
}

async function editArchivedEvent(eventId) {
  if (!isAdmin || !eventId) return;
  const {data:event,error} = await sb.from("events").select("id,title,created_at,result,is_current").eq("id",eventId).maybeSingle();
  if (error || !event) {
    showNotice("Не удалось загрузить вечер для редактирования: " + (error?.message || "вечер не найден"));
    return;
  }
  if (event.is_current) {
    showNotice("Редактирование доступно только для завершённых вечеров.");
    return;
  }
  const values = await showArchivedEventEditor(event);
  if (!values) return;
  const createdAt = new Date(values.date + "T12:00:00+05:00").toISOString();
  const {error:updateError} = await sb.from("events").update({title:values.title,created_at:createdAt,result:values.result}).eq("id",eventId).eq("is_current",false);
  if (updateError) {
    showNotice("Не удалось сохранить вечер: " + updateError.message);
    return;
  }
  for (let index = 0; index < 2; index++) {
    const trackId = values.result.track[index];
    const track = categories.find(option => option.category === "track" && String(option.id) === String(trackId));
    if (!track) continue;
    const {error:trackError} = await sb.from("gt3_race_results").update({track_name:track.label}).eq("event_id",eventId).eq("race_number",index + 1);
    if (trackError) {
      console.error("Не удалось синхронизировать трассу хот-лапов",trackError);
      showNotice("Вечер сохранён, но не удалось обновить трассу в одной из записей хот-лапов: " + trackError.message);
      await loadHistory();
      await loadGT3Records();
      return;
    }
  }
  await loadHistory();
  await loadGT3Records();
  showNotice("Старый вечер обновлён. История и хот-лап таблицы пересчитаны.");
}

async function deleteArchivedEvent(eventId) {
  if (!isAdmin || !eventId) return;

  const event = await sb
    .from("events")
    .select("id,title,is_current")
    .eq("id", eventId)
    .maybeSingle();

  if (event.error) {
    showNotice("Не удалось проверить событие: " + event.error.message);
    return;
  }

  if (!event.data) {
    showNotice("Это событие уже удалено.");
    await loadHistory();
    return;
  }

  if (event.data.is_current) {
    showNotice("Нельзя удалить текущий гоночный вечер.");
    return;
  }

  if (!await showConfirm(
    `Полностью удалить вечер «${event.data.title}»?\n\n` +
    "Будут удалены его голоса, записи GT3 и все хот-лапы. " +
    "Это действие нельзя отменить."
  )) return;

  const button = document.querySelector(`[data-delete-event="${eventId}"]`);
  if (button) button.disabled = true;

  const { error: votesError } = await sb
    .from("votes")
    .delete()
    .eq("event_id", eventId);

  if (votesError) {
    if (button) button.disabled = false;
    showNotice("Не удалось удалить голоса: " + votesError.message);
    return;
  }

  const { error: racesError } = await sb
    .from("gt3_race_results")
    .delete()
    .eq("event_id", eventId);

  if (racesError) {
    if (button) button.disabled = false;
    showNotice("Не удалось удалить записи GT3: " + racesError.message);
    return;
  }

  const { error: eventError } = await sb
    .from("events")
    .delete()
    .eq("id", eventId)
    .eq("is_current", false);

  if (eventError) {
    if (button) button.disabled = false;
    showNotice(
      "Голоса и записи GT3 удалены, но само событие удалить не удалось: " +
      eventError.message
    );
    return;
  }

  await loadHistory();
  await loadGT3Records();

  showNotice("Гоночный вечер и все связанные с ним данные удалены.");
}

if (sb) {
  sb.auth.getSession().then(({ data }) => {
    currentUser = data.session?.user || null;
    init();
  });

  sb.auth.onAuthStateChange((_event, session) => {
    currentUser = session?.user || null;
  });
} else {
  init();
}
