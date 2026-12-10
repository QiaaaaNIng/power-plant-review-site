(() => {
  "use strict";

  const DATA = window.EE_DATA;
  if (!DATA) {
    document.getElementById("app").innerHTML = '<div class="empty-state"><h2>题库没有加载</h2><p>请检查 data/content.js 是否存在。</p></div>';
    return;
  }

  const KEY = "ee_review_state_v1";
  const QMAP = new Map(DATA.questions.map((q) => [q.id, q]));
  const TOPICMAP = new Map(DATA.topics.map((t) => [t.id, t]));
  const PAPERMAP = new Map(DATA.papers.map((p) => [p.id, p]));
  const FORMULAMAP = new Map(DATA.formulas.map((f) => [f.id, f]));
  const TYPE_META = {
    choice: { label: "选择题", desc: "四选一，抓设备、符号和主接线判断", color: "navy" },
    calc: { label: "计算题", desc: "公式、单位、代入、校验", color: "rust" },
    analysis: { label: "主接线分析", desc: "选形式、说理由、写倒闸", color: "teal" },
    design: { label: "主接线设计", desc: "主变、接线、画图、说明", color: "gold" },
    secondary: { label: "二次回路设计", desc: "控制、保护、防跳、极性", color: "navy" },
    drawing: { label: "画图/设计", desc: "主接线设计与二次回路设计", color: "gold" },
  };
  const PRACTICE_TYPES = ["choice", "analysis", "calc", "drawing"];
  const OBJECTIVE = new Set(["choice"]);
  const app = document.getElementById("app");
  const toastEl = document.getElementById("toast");
  let toastTimer = null;

  let state = loadState();
  const ui = {
    route: "home",
    topic: "t1",
    session: null,
    pending: "",
    paperAnswers: false,
    filterType: "choice",
    filterTopic: "all",
    drawMode: "pen",
  };

  /* ----------------------------- storage ----------------------------- */
  function emptyState() {
    return { answers: {}, self: {}, drawings: {}, lastRoute: "home", createdAt: Date.now() };
  }
  function loadState() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!raw || typeof raw !== "object") return emptyState();
      return {
        ...emptyState(),
        ...raw,
        answers: raw.answers && typeof raw.answers === "object" ? raw.answers : {},
        self: raw.self && typeof raw.self === "object" ? raw.self : {},
        drawings: raw.drawings && typeof raw.drawings === "object" ? raw.drawings : {},
      };
    } catch (e) {
      return emptyState();
    }
  }
  function saveState() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  /* ----------------------------- helpers ----------------------------- */
  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function escapeAttr(value) { return escapeHtml(value); }
  function nl2br(value) { return escapeHtml(value).replace(/\n/g, "<br>"); }
  function qById(id) { return QMAP.get(id); }
  function topicById(id) { return TOPICMAP.get(id); }
  function typeMeta(type) { return TYPE_META[type] || { label: type, desc: "" }; }
  function isObjective(type) { return OBJECTIVE.has(type); }
  function normalize(value) {
    return String(value ?? "").toUpperCase().replace(/\s+/g, "").replace(/[，。；、,.;:：]/g, "");
  }
  function sortLetters(value) { return String(value ?? "").toUpperCase().replace(/[^A-Z]/g, "").split("").sort().join(""); }
  function isCorrect(q, value) {
    if (q.type === "multi") return sortLetters(value) === sortLetters(q.answer);
    if (q.type === "fill") {
      const accepted = Array.isArray(q.accepted) && q.accepted.length ? q.accepted : [q.answer];
      return accepted.some((a) => normalize(a) === normalize(value));
    }
    return String(value) === String(q.answer);
  }
  function optionByKey(q, key) { return (q.options || []).find((o) => o.key === key); }
  function pointsFor(q) { return Number(q.points) || 1; }
  function selfScoreFor(q) { return Number(state.self[q.id]) || 0; }
  function answerRecord(q) { return state.answers[q.id] || null; }
  function topicQuestions(topicId, type = "all") {
    return DATA.questions.filter((q) => {
      const typeOk = type === "all"
        || (type === "drawing" ? (q.type === "design" || q.type === "secondary") : q.type === type);
      return (topicId === "all" || q.topic === topicId) && typeOk;
    });
  }
  function shuffle(list) {
    const arr = list.slice();
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
  function toast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("is-visible"), 2200);
  }
  function scrollTop() { window.scrollTo({ top: 0, behavior: "smooth" }); }
  function navigate(route) {
    window.location.hash = route;
    if (window.location.hash === `#${route}`) render();
  }
  function parseHash() {
    const raw = window.location.hash.replace(/^#/, "") || "home";
    const [route, id] = raw.split("/");
    return { route, id };
  }

  /* ----------------------------- render ------------------------------ */
  function render(options = {}) {
    const scrollY = window.scrollY;
    const { route, id } = parseHash();
    ui.route = route;
    updateNav(route);
    switch (route) {
      case "knowledge":
        app.innerHTML = renderKnowledge(id);
        break;
      case "practice":
        app.innerHTML = renderPractice();
        break;
      case "paper":
        app.innerHTML = id ? renderPaper(id) : renderPaperList();
        break;
      case "formulas":
        app.innerHTML = renderFormulas();
        break;
      case "stats":
        app.innerHTML = renderStats();
        break;
      case "home":
      default:
        app.innerHTML = renderHome();
        break;
    }
    document.title = `${routeTitle(route, id)} · 发电厂变电站电气部分`;
    if (route === "practice") setTimeout(setupDrawCanvas, 0);
    if (options.preserveScroll) window.scrollTo(0, scrollY);
    else window.scrollTo(0, 0);
  }
  function routeTitle(route, id) {
    if (route === "knowledge") return id ? topicById(id)?.title || "知识点" : "知识点";
    if (route === "paper") return id ? PAPERMAP.get(id)?.title || "模拟卷" : "模拟卷";
    return { home: "首页", practice: "刷题", formulas: "公式速查", stats: "学习数据" }[route] || "复习";
  }
  function updateNav(route) {
    document.querySelectorAll("[data-nav]").forEach((el) => {
      const key = el.dataset.nav;
      const active = key === route || (route === "knowledge" && key === "knowledge");
      el.classList.toggle("is-active", active);
      if (active) el.setAttribute("aria-current", "page");
      else el.removeAttribute("aria-current");
    });
  }

  /* ----------------------------- home -------------------------------- */
  function renderHome() {
    const counts = countByType();
    const objectiveCount = DATA.questions.filter((q) => isObjective(q.type)).length;
    const bigCount = DATA.questions.length - objectiveCount;
    return `
      <section class="hero">
        <div class="hero-copy">
          <div class="eyebrow">POWER PLANT · SUBSTATION · FINAL REVIEW</div>
          <h1>发电厂变电站<br><em>电气部分</em></h1>
          <p class="hero-lead">
            考试只考四类：选择题、主接线分析、画图/设计、计算。这里也只保留这四类，
            按老师给的范围整理一次设备与符号、发热与电动力、开关电器、主接线、厂用电、无功补偿、互感器、二次回路。
            选择题先拿稳，主接线和计算按模板写，不会写也要把公式、单位、理由写满。
          </p>
          <div class="hero-tags">
            <span>${DATA.meta.questionCount} 道题</span>
            <span>${DATA.meta.topicCount} 个专题</span>
            <span>${DATA.meta.paperCount} 套模拟卷</span>
            <span>只保留选择/分析/画图/计算</span>
          </div>
        </div>
        <aside class="exam-card">
          <div class="eyebrow">EXAM STRUCTURE</div>
          <h3>六道大题 · 100 分</h3>
          <p>先把题型和答题顺序认熟，再进题库练。</p>
          <div class="exam-list">
            ${DATA.meta.exam.map((x) => `
              <div class="exam-row"><b>${x.n}</b><div><strong>${escapeHtml(x.title)}</strong><span>${escapeHtml(x.detail)}</span></div></div>
            `).join("")}
          </div>
        </aside>
      </section>

      <div class="metric-strip">
        <div class="metric"><span>题库总量</span><strong>${DATA.meta.questionCount}<small> 题</small></strong><small>选择/判断/填空/简答/计算/大题</small></div>
        <div class="metric"><span>客观题</span><strong>${objectiveCount}<small> 题</small></strong><small>选择、多选、判断、填空</small></div>
        <div class="metric"><span>主观/大题</span><strong>${bigCount}<small> 道</small></strong><small>简答、计算、主接线、二次</small></div>
        <div class="metric"><span>模拟卷</span><strong>${DATA.meta.paperCount}<small> 套</small></strong><small>每套 100 分，带答案</small></div>
      </div>

      <section class="section">
        <div class="section-head">
          <div><div class="eyebrow">QUICK START</div><h2 class="section-title">按题型刷</h2></div>
          <p class="section-sub">先刷选择/判断/填空稳基础；计算题一定先写公式和单位；主接线题先自己在纸上画。</p>
        </div>
        <div class="quick-grid">
          ${PRACTICE_TYPES.map((type, i) => `
            <button type="button" class="quick-card" data-action="start-type" data-type="${type}">
              <span class="num">0${i + 1} · ${counts[type] || 0} 题</span>
              <strong>${typeMeta(type).label}</strong>
              <p>${typeMeta(type).desc}</p>
              <span class="arrow">→</span>
            </button>
          `).join("")}
        </div>
      </section>

      <section class="section">
        <div class="section-head">
          <div><div class="eyebrow">TOPICS</div><h2 class="section-title">按专题复习</h2></div>
          <p class="section-sub">每个专题都带教材页码、关键点、公式和易错提醒；先看知识点，再刷对应题。</p>
        </div>
        <div class="topic-grid">
          ${DATA.topics.map((topic) => topicCard(topic)).join("")}
        </div>
      </section>

      <section class="section">
        <div class="section-head">
          <div><div class="eyebrow">MOCK PAPERS</div><h2 class="section-title">模拟卷</h2></div>
          <p class="section-sub">按六道大题结构出卷：选择题 → 主接线分析 → 发热/电动力 → 电功率 → 主接线设计 → 二次回路。</p>
        </div>
        <div class="paper-grid">${DATA.papers.map((paper) => paperCard(paper)).join("")}</div>
      </section>

      <section class="section">
        <div class="section-head">
          <div><div class="eyebrow">ANSWER ROUTE</div><h2 class="section-title">大题怎么写</h2></div>
          <p class="section-sub">老师会给公式，关键是别乱套：先判断对象和条件，再写公式、单位、代入和结论。</p>
        </div>
        <div class="strategy-grid">
          ${DATA.strategy.map((s) => `<div class="strategy-card"><strong>${escapeHtml(s.title)}</strong><ol>${s.steps.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ol></div>`).join("")}
        </div>
      </section>

      <section class="section">
        <div class="card card-pad" style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div><div class="eyebrow">FORMULA CHECK</div><h2 class="section-title">公式速查</h2><p class="section-sub">每个公式都标了单位、适用条件和最容易错的点。</p></div>
          <button type="button" class="btn btn-primary" data-nav="formulas">打开公式页 →</button>
        </div>
      </section>
    `;
  }
  function topicCard(topic) {
    const qs = topicQuestions(topic.id);
    return `<button type="button" class="topic-card" data-topic="${topic.id}">
      <div class="topic-top"><span class="topic-tag">${escapeHtml(topic.tag)}</span><span class="topic-page">${escapeHtml(topic.short)}</span></div>
      <h3>${escapeHtml(topic.title)}</h3>
      <p>${escapeHtml(topic.summary)}</p>
      <div class="topic-foot"><span>${qs.length} 道题</span><span>${topic.formulas.length ? "含公式" : "概念为主"}</span></div>
    </button>`;
  }
  function paperCard(paper) {
    return `<button type="button" class="paper-card" data-paper="${paper.id}">
      <div class="paper-code">${paper.id.replace("paper", "PAPER ")}</div>
      <h3>${escapeHtml(paper.title)}</h3>
      <p>${escapeHtml(paper.desc)}</p>
      <div class="paper-meta"><span>${paper.minutes} 分钟</span><span>${paper.total} 分</span><span>${paper.sections.length} 大题</span></div>
    </button>`;
  }

  /* ----------------------------- knowledge --------------------------- */
  function renderKnowledge(id) {
    const selected = topicById(id) || topicById(ui.topic) || DATA.topics[0];
    ui.topic = selected.id;
    const detail = renderTopic(selected);
    return `
      <div class="page-head">
        <div><div class="eyebrow">KNOWLEDGE MAP</div><h1>知识点</h1><p>按老师给的范围和教材页码整理；先看主线，再进专题。</p></div>
        <button type="button" class="btn btn-ghost" data-nav="home">回首页</button>
      </div>
      <div class="knowledge-layout" style="margin-top:16px">
        <aside class="topic-list">
          ${DATA.topics.map((t) => `<button type="button" class="topic-list-item ${t.id === selected.id ? "is-active" : ""}" data-topic="${t.id}">${escapeHtml(t.title)}<span>${escapeHtml(t.short)} · ${t.tag}</span></button>`).join("")}
        </aside>
        <div>${detail}${selected.id === "t1" ? renderSymbols() : ""}</div>
      </div>`;
  }
  function renderTopic(topic) {
    const related = topicQuestions(topic.id);
    const formulas = topic.formulas.map((id) => FORMULAMAP.get(id)).filter(Boolean);
    return `<article class="card topic-detail">
      <div class="eyebrow">TOPIC · ${escapeHtml(topic.short)}</div>
      <h1>${escapeHtml(topic.title)}</h1>
      <p class="topic-summary">${escapeHtml(topic.summary)}</p>
      <div class="topic-meta"><span>${escapeHtml(topic.tag)}</span><span>${related.length} 道相关题</span><span>教材 ${escapeHtml(topic.short)}</span></div>
      ${topic.diagram ? `<div class="diagram-frame"><img src="${escapeAttr(topic.diagram)}" alt="${escapeAttr(topic.title)}示意图"><div class="diagram-caption">${escapeHtml(topic.title)} · 单线示意图</div></div>` : ""}
      <h2 style="margin-top:22px;font-size:22px">核心知识点</h2>
      <ol class="point-list">${topic.points.map((p, i) => `<li data-n="${String(i + 1).padStart(2, "0")}">${escapeHtml(p)}</li>`).join("")}</ol>
      ${formulas.length ? `<h2 style="margin-top:22px;font-size:22px">本专题公式</h2>${formulas.map(formulaBox).join("")}` : ""}
      <h2 style="margin-top:22px;font-size:22px">易错提醒</h2>
      <ul class="trap-list">${topic.traps.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ul>
      <div class="question-actions">
        <div class="group">
          <button type="button" class="btn btn-primary btn-small" data-action="start-topic" data-topic="${topic.id}">刷本专题（${related.length} 题）</button>
          <button type="button" class="btn btn-ghost btn-small" data-nav="formulas">公式速查</button>
        </div>
        <span class="muted small">教材页码：${escapeHtml(topic.short)}</span>
      </div>
    </article>`;
  }
  function formulaBox(f) {
    return `<div class="formula-box">
      <div class="formula-name">${escapeHtml(f.group)} · ${escapeHtml(f.name)}</div>
      <div class="formula-expr">${escapeHtml(f.expr)}</div>
      <div class="formula-meta">${escapeHtml(f.units)}<br>条件：${escapeHtml(f.condition)}</div>
    </div>`;
  }
  function renderSymbols() {
    return `<section class="card card-pad" style="margin-top:16px">
      <div class="eyebrow">SYMBOLS</div><h2 class="section-title">常用图形/文字符号</h2>
      <p class="section-sub" style="margin:4px 0 10px">先认符号再画图；主接线图里 QF、QS、W 三个最关键。</p>
      <table class="symbol-table"><thead><tr><th>符号</th><th>名称</th><th>备注</th></tr></thead><tbody>
        ${DATA.symbols.map((s) => `<tr><td>${escapeHtml(s.sym)}</td><td>${escapeHtml(s.name)}</td><td>${escapeHtml(s.note)}</td></tr>`).join("")}
      </tbody></table>
    </section>`;
  }

  /* ----------------------------- practice ---------------------------- */
  function renderPractice() {
    if (!ui.session) return renderPracticeSetup();
    return renderPracticeSession();
  }
  function renderPracticeSetup() {
    const type = ui.filterType || "choice";
    const topic = ui.filterTopic || "all";
    const qs = topicQuestions(topic, type);
    return `
      <div class="page-head">
        <div><div class="eyebrow">PRACTICE</div><h1>刷题</h1><p>按题型或专题开始；客观题自动判，主观题对答案自评。</p></div>
        <button type="button" class="btn btn-ghost" data-nav="home">回首页</button>
      </div>
      <div class="practice-wrap" style="margin-top:18px">
        <div class="card card-pad">
          <div class="eyebrow">FILTER</div>
          <h2 class="section-title" style="font-size:24px">选择练习范围</h2>
          <div class="pill-row">
            ${PRACTICE_TYPES.map((t) => `<button type="button" class="pill ${t === type ? "is-active" : ""}" data-action="filter-type" data-type="${t}">${typeMeta(t).label}<span class="count">${countByType()[t] || 0}</span></button>`).join("")}
          </div>
          <label class="small muted" for="practiceTopic">专题</label>
          <select id="practiceTopic" class="answer-input" style="max-width:420px;margin-top:6px" data-practice-topic>
            <option value="all" ${topic === "all" ? "selected" : ""}>全部专题</option>
            ${DATA.topics.map((t) => `<option value="${t.id}" ${topic === t.id ? "selected" : ""}>${escapeHtml(t.title)}</option>`).join("")}
          </select>
          <p class="muted small" style="margin-top:10px">当前范围：<b>${typeMeta(type).label}</b> · ${topic === "all" ? "全部专题" : escapeHtml(topicById(topic)?.title || "")} · ${qs.length} 题</p>
          <div class="question-actions">
            <div class="group"><button type="button" class="btn btn-primary" data-action="begin-practice">开始练习 →</button><button type="button" class="btn btn-ghost" data-nav="stats">看学习数据</button></div>
            <span class="muted small">建议先刷选择/判断，再做计算和主接线</span>
          </div>
        </div>
      </div>`;
  }
  function renderPracticeSession() {
    const s = ui.session;
    if (!s) return renderPracticeSetup();
    if (s.finished) return renderPracticeResult();
    const q = qById(s.ids[s.idx]);
    if (!q) return `<div class="empty-state"><h2>题目不存在</h2><button class="btn" data-action="exit-practice">返回</button></div>`;
    const answered = Boolean(s.answers[q.id]);
    const revealed = Boolean(s.revealed);
    const record = s.answers[q.id];
    const objective = isObjective(q.type);
    const meta = typeMeta(q.type);
    const progress = Math.round((s.idx / s.ids.length) * 100);
    const options = q.options || [];
    const selected = q.type === "multi" ? (ui.pending || record?.value || "") : (ui.pending || record?.value || "");
    return `<div class="practice-wrap">
      <div class="practice-toolbar">
        <div><div class="eyebrow">${escapeHtml(meta.label)} · ${s.idx + 1} / ${s.ids.length}</div><div class="progress">已完成 ${s.ids.filter((id) => s.answers[id] || state.self[id]).length} / ${s.ids.length}</div></div>
        <div class="group"><button type="button" class="btn btn-ghost btn-small" data-action="exit-practice">退出</button><button type="button" class="btn btn-ghost btn-small" data-action="skip-question">跳过</button></div>
      </div>
      <div class="progress-bar"><span style="width:${progress}%"></span></div>
      <article class="card question-card" style="margin-top:12px">
        <div class="question-kicker"><span class="qtype">${escapeHtml(meta.label)}</span><span>${escapeHtml(topicById(q.topic)?.title || "")}</span><span>${pointsFor(q)} 分</span><span>${escapeHtml(q.difficulty || "")}</span></div>
        <div class="question-stem">${nl2br(q.stem)}</div>
        <div class="question-page">教材 ${escapeHtml(q.page || "—")}${q.formula ? ` · 公式：${escapeHtml(q.formula)}` : ""}</div>
        ${q.diagram ? `<div class="diagram-frame"><img src="${escapeAttr(q.diagram)}" alt="题目示意图"></div>` : ""}
        ${renderPracticeBody(q, selected, answered, objective)}
        ${answered || revealed ? renderPracticeFeedback(q, record, revealed) : ""}
        <div class="question-actions">
          <div class="group">
            ${!answered && !revealed && objective ? '<button type="button" class="btn btn-primary" data-action="submit-answer">提交答案</button>' : ""}
            ${!answered && !revealed && !objective ? '<button type="button" class="btn btn-primary" data-action="reveal-answer">看参考答案</button>' : ""}
            ${answered || revealed ? `<button type="button" class="btn btn-primary" data-action="next-question">${s.idx + 1 >= s.ids.length ? "看结果" : "下一题"} →</button>` : ""}
            <button type="button" class="btn btn-ghost" data-action="prev-question" ${s.idx === 0 ? "disabled" : ""}>上一题</button>
          </div>
          <span class="muted small">${answered ? "已记录" : "答案只保存在本浏览器"}</span>
        </div>
      </article>
    </div>`;
  }
  function renderPracticeBody(q, selected, answered, objective) {
    if (q.type === "choice" || q.type === "judge" || q.type === "multi") {
      const opts = q.type === "judge" ? [{ key: "T", text: "正确 √" }, { key: "F", text: "错误 ×" }] : q.options;
      return `<div class="options">${opts.map((o) => {
        const isSel = q.type === "multi" ? selected.includes(o.key) : selected === o.key;
        const correct = answered && q.type === "multi" ? q.answer.includes(o.key) : answered && q.answer === o.key;
        const wrong = answered && isSel && !correct;
        return `<button type="button" class="option ${isSel ? "is-selected" : ""} ${correct ? "is-correct" : ""} ${wrong ? "is-wrong" : ""}" data-action="pick-option" data-value="${o.key}" ${answered ? "disabled" : ""}><span class="key">${o.key}</span><span>${escapeHtml(o.text)}</span></button>`;
      }).join("")}</div>`;
    }
    if (q.type === "fill") {
      return `<input id="practiceInput" class="answer-input" data-practice-input placeholder="填写答案，按回车或点提交" value="${escapeAttr(selected)}" ${answered ? "disabled" : ""}>`;
    }
    const drawPad = (q.type === "design" || q.type === "secondary")
      ? `<div class="draw-pad">
          <div class="draw-toolbar">
            <button type="button" class="btn btn-ghost btn-small ${ui.drawMode === "pen" ? "is-active" : ""}" data-action="draw-mode" data-mode="pen">画笔</button>
            <button type="button" class="btn btn-ghost btn-small ${ui.drawMode === "eraser" ? "is-active" : ""}" data-action="draw-mode" data-mode="eraser">橡皮</button>
            <button type="button" class="btn btn-ghost btn-small" data-action="clear-draw">清空画布</button>
            <span>直接在框里画；说明可以写在下面</span>
          </div>
          <canvas class="draw-canvas" data-draw-canvas width="1000" height="560" aria-label="作图区"></canvas>
        </div>`
      : "";
    return `${drawPad}<textarea class="answer-textarea" data-practice-textarea placeholder="${q.type === "design" || q.type === "secondary" ? "补充文字说明：设备、接线形式、操作顺序、校验结论" : "先写答题要点/公式/步骤，再展开答案；也可以写在纸上"}">${escapeHtml(selected)}</textarea>`;
  }

  function setupDrawCanvas() {
    const q = currentQuestion();
    if (!q || (q.type !== "design" && q.type !== "secondary")) return;
    const canvas = document.querySelector("[data-draw-canvas]");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const saved = state.drawings[q.id];
    if (saved) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      img.src = saved;
    }
    let drawing = false;
    let last = null;
    const point = (event) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: (event.clientX - rect.left) * canvas.width / rect.width,
        y: (event.clientY - rect.top) * canvas.height / rect.height,
      };
    };
    canvas.addEventListener("pointerdown", (event) => {
      drawing = true;
      last = point(event);
      canvas.setPointerCapture?.(event.pointerId);
      event.preventDefault();
    });
    canvas.addEventListener("pointermove", (event) => {
      if (!drawing) return;
      const p = point(event);
      ctx.globalCompositeOperation = ui.drawMode === "eraser" ? "destination-out" : "source-over";
      ctx.strokeStyle = ui.drawMode === "eraser" ? "rgba(0,0,0,1)" : "#173b57";
      ctx.lineWidth = ui.drawMode === "eraser" ? 24 : 3.2;
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      last = p;
      event.preventDefault();
    });
    const endDraw = () => {
      if (!drawing) return;
      drawing = false;
      try {
        state.drawings[q.id] = canvas.toDataURL("image/png");
        saveState();
      } catch (e) { /* ignore */ }
    };
    canvas.addEventListener("pointerup", endDraw);
    canvas.addEventListener("pointercancel", endDraw);
    canvas.addEventListener("pointerleave", endDraw);
  }
  function renderPracticeFeedback(q, record, revealed) {
    if (q.type === "short" || q.type === "calc" || q.type === "analysis" || q.type === "design" || q.type === "secondary") {
      const score = Number(state.self[q.id]) || 0;
      return `<div class="feedback ${score >= q.points * 0.6 ? "" : "is-wrong"}"><strong>参考答案与评分点</strong><div class="answer-panel"><p>${escapeHtml(q.answer)}</p>${q.rubric?.length ? `<ul class="rubric-list">${q.rubric.map((r) => `<li>${escapeHtml(r)}</li>`).join("")}</ul>` : ""}</div>
        <div class="self-score">自评：<select data-self-score="${q.id}">${Array.from({ length: pointsFor(q) + 1 }, (_, i) => `<option value="${i}" ${i === score ? "selected" : ""}>${i}</option>`).join("")}</select> / ${pointsFor(q)} 分 <span class="muted small">（按点给分，不要求原文）</span></div></div>`;
    }
    const correct = record?.correct;
    const answerText = q.type === "judge"
      ? (q.answer === "T" ? "正确 √" : "错误 ×")
      : q.type === "multi" ? q.answer : `${q.answer}${optionByKey(q, q.answer) ? `．${optionByKey(q, q.answer).text}` : ""}`;
    return `<div class="feedback ${correct ? "" : "is-wrong"}"><strong>${correct ? "答对了" : "答错了"}</strong>　正确答案：<b>${escapeHtml(answerText)}</b><span class="ref">${escapeHtml(q.explanation || "")}</span></div>`;
  }

  function startPractice(type, topic) {
    let qs = topicQuestions(topic || "all", type || "all");
    if (!qs.length) { toast("这个范围还没有题"); return; }
    qs = shuffle(qs).slice(0, Math.min(qs.length, 20));
    ui.filterType = type || "all";
    ui.filterTopic = topic || "all";
    ui.session = { ids: qs.map((q) => q.id), idx: 0, type, topic, answers: {}, revealed: false, finished: false };
    ui.pending = "";
    navigate("practice");
  }
  function startPaperPractice(paperId) {
    const paper = PAPERMAP.get(paperId);
    if (!paper) return;
    const ids = paper.sections.flatMap((section) => section.items);
    ui.session = { ids, idx: 0, type: "paper", topic: "all", paperId, answers: {}, revealed: false, finished: false };
    ui.pending = "";
    navigate("practice");
    toast(`已进入 ${paper.title}：按顺序做，答案在每题提交/展开后显示`);
  }
  function currentQuestion() {
    const s = ui.session;
    return s ? qById(s.ids[s.idx]) : null;
  }
  function submitAnswer() {
    const q = currentQuestion();
    if (!q) return;
    let value = ui.pending;
    if (q.type === "fill") {
      const input = document.getElementById("practiceInput");
      value = input ? input.value : ui.pending;
    }
    if (!value && value !== 0) { toast("先选择或填写答案"); return; }
    const correct = isCorrect(q, value);
    ui.session.answers[q.id] = { value, correct, at: Date.now() };
    state.answers[q.id] = { value, correct, at: Date.now() };
    saveState();
    ui.pending = "";
    render({ preserveScroll: true });
  }
  function revealAnswer() {
    const q = currentQuestion();
    if (!q) return;
    ui.session.revealed = true;
    render({ preserveScroll: true });
  }
  function nextQuestion() {
    const s = ui.session;
    if (!s) return;
    if (s.idx + 1 >= s.ids.length) {
      s.finished = true;
      render();
      scrollTop();
      return;
    }
    s.idx += 1;
    s.revealed = false;
    ui.pending = "";
    render();
    scrollTop();
  }
  function prevQuestion() {
    const s = ui.session;
    if (!s || s.idx <= 0) return;
    s.idx -= 1;
    s.revealed = false;
    ui.pending = "";
    render();
    scrollTop();
  }
  function renderPracticeResult() {
    const s = ui.session;
    let earned = 0, total = 0, correct = 0, objectiveCount = 0;
    for (const id of s.ids) {
      const q = qById(id);
      if (!q) continue;
      total += pointsFor(q);
      if (isObjective(q.type)) {
        objectiveCount += 1;
        const rec = s.answers[id];
        if (rec?.correct) { correct += 1; earned += pointsFor(q); }
      } else {
        earned += Number(state.self[id]) || 0;
      }
    }
    return `<div class="practice-wrap">
      <div class="card result-card">
        <div class="eyebrow">ROUND COMPLETE</div>
        <div class="score">${Math.round((earned / Math.max(1, total)) * 100)}<small> / 100</small></div>
        <p>本轮 ${s.ids.length} 题 · 客观题答对 ${correct}/${objectiveCount} · 主观自评 ${earned} / ${total} 分</p>
        <p class="muted small">客观题会进复习记录；主观题按评分点自评，别只写一个结论。</p>
        <div class="result-actions">
          <button type="button" class="btn btn-primary" data-action="restart-practice">再刷一轮</button>
          <button type="button" class="btn" data-action="exit-practice">换范围</button>
          <button type="button" class="btn btn-ghost" data-nav="stats">看总数据</button>
        </div>
      </div>
    </div>`;
  }

  /* ----------------------------- paper ------------------------------- */
  function renderPaperList() {
    return `<div class="page-head"><div><div class="eyebrow">MOCK PAPERS</div><h1>模拟卷</h1><p>每套 100 分、120 分钟；先做题，再展开答案，按评分点自评。</p></div><button type="button" class="btn btn-ghost" data-nav="home">回首页</button></div>
      <div class="paper-grid" style="margin-top:16px">${DATA.papers.map(paperCard).join("")}</div>
      <div class="card card-pad" style="margin-top:16px"><div class="eyebrow">HOW TO USE</div><h2 class="section-title" style="font-size:23px">模拟卷使用建议</h2><p class="section-sub" style="margin-top:5px">先按 120 分钟闭卷做，计算题把公式和单位写全，主接线题先在纸上画；做完再点“显示答案”，按评分点给自己打分。不会写也要把能判断的公式、理由、设备写上去。</p></div>`;
  }
  function renderPaper(id) {
    const paper = PAPERMAP.get(id);
    if (!paper) return `<div class="empty-state"><h2>试卷不存在</h2><button class="btn" data-nav="paper">返回</button></div>`;
    const show = ui.paperAnswers;
    return `<div class="paper-page">
      <div class="paper-cover">
        <div class="eyebrow" style="color:#e6bc84">MOCK PAPER · 100 POINTS</div>
        <h1>${escapeHtml(paper.title)}</h1>
        <p>${escapeHtml(paper.desc)}</p>
        <div class="meta"><span>${paper.minutes} 分钟</span><span>满分 ${paper.total}</span><span>${paper.sections.length} 道大题</span><span>闭卷 · 先做后看答案</span></div>
      </div>
      <div class="paper-actions">
        <button type="button" class="btn btn-primary btn-small" data-action="do-paper" data-paper-id="${paper.id}">按顺序做这套卷 →</button>
        <button type="button" class="btn btn-ghost btn-small" data-action="toggle-paper-answers">${show ? "隐藏答案" : "显示答案"}</button>
        <button type="button" class="btn btn-ghost btn-small" data-action="print-paper">打印试卷</button>
        <button type="button" class="btn btn-ghost btn-small" data-nav="paper">换一套</button>
      </div>
      <div class="paper-note">答案默认隐藏。建议先自己写，再展开核对；计算题按“公式+单位+代入+结果”给分，主接线题按“形式+理由+运行/倒闸+图”给分。<br><b>分值说明：</b>老师没有给每题分值，这里暂按“选择 20 + 分析 15 + 发热 15 + 电功率 20 + 主接线设计 20 + 二次 10”排；老师给分值后可以改。</div>
      ${paper.sections.map((section) => renderPaperSection(section, show)).join("")}
      <div class="paper-note"><b>总评分建议：</b>选择题按标准答案；分析/设计题按评分点分层给分；计算题公式 3 分、代入 3 分、结果 2 分、单位/校验 2 分（按题调整）。</div>
    </div>`;
  }
  function renderPaperSection(section, show) {
    const itemPoints = section.type === "choice"
      ? Math.round(section.points / Math.max(1, section.items.length))
      : section.points;
    return `<section class="paper-section">
      <div class="paper-section-head"><h2>${escapeHtml(section.title)}</h2><span>${escapeHtml(section.rule)}</span></div>
      ${section.items.map((qid, index) => {
        const q = qById(qid);
        if (!q) return "";
        return `<article class="paper-q">
          <div class="paper-q-head"><span>${index + 1}.</span><span>${itemPoints} 分</span></div>
          <div class="paper-q-stem">${nl2br(q.stem)}</div>
          ${q.diagram ? `<div class="paper-figure"><img src="${escapeAttr(q.diagram)}" alt="题目示意图"></div>` : ""}
          ${q.options?.length ? `<div class="paper-options">${q.options.map((o) => `<div>${o.key}．${escapeHtml(o.text)}</div>`).join("")}</div>` : ""}
          ${(q.type === "design" || q.type === "secondary") ? `<div class="paper-draw-box">作图区（可在“按顺序做这套卷”里用画板，或在纸上画）</div>` : ""}
          ${show ? `<div class="paper-answer"><h4>参考答案</h4><p>${escapeHtml(q.answer)}</p>${q.rubric?.length ? `<div class="rubric">${q.rubric.map((r) => `<span>· ${escapeHtml(r)}</span>`).join("")}</div>` : ""}${q.formula ? `<div class="rubric"><span>公式：${escapeHtml(q.formula)}</span></div>` : ""}</div>` : ""}
        </article>`;
      }).join("")}
    </section>`;
  }

  /* ----------------------------- formulas ---------------------------- */
  function renderFormulas() {
    const groups = [...new Set(DATA.formulas.map((f) => f.group))];
    return `<div class="page-head"><div><div class="eyebrow">FORMULA SHEET</div><h1>公式速查</h1><p>公式老师会给，但对象、单位、条件要自己判断；先看“适用条件”和“易错点”。</p></div><button type="button" class="btn btn-ghost" data-nav="home">回首页</button></div>
      ${groups.map((group) => `<section class="section"><div class="section-head"><div><div class="eyebrow">${escapeHtml(group)}</div><h2 class="section-title">${escapeHtml(group)}</h2></div></div><div class="formula-grid">${DATA.formulas.filter((f) => f.group === group).map((f) => `<article class="formula-card"><div class="group">${escapeHtml(f.name)}</div><h3>${escapeHtml(f.name)}</h3><div class="expr">${escapeHtml(f.expr)}</div><dl><dt>单位</dt><dd>${escapeHtml(f.units)}</dd><dt>条件</dt><dd>${escapeHtml(f.condition)}</dd><dt>易错</dt><dd class="trap">${escapeHtml(f.traps)}</dd></dl></article>`).join("")}</div></section>`).join("")}
      <section class="section"><div class="section-head"><div><div class="eyebrow">SYMBOLS</div><h2 class="section-title">符号表</h2></div></div>${renderSymbols()}</section>`;
  }

  /* ----------------------------- stats ------------------------------- */
  function renderStats() {
    const objective = DATA.questions.filter((q) => isObjective(q.type));
    const attempted = objective.filter((q) => state.answers[q.id]);
    const correct = attempted.filter((q) => state.answers[q.id]?.correct);
    const subjective = DATA.questions.filter((q) => !isObjective(q.type) && state.self[q.id] !== undefined);
    const selfTotal = subjective.reduce((sum, q) => sum + (Number(state.self[q.id]) || 0), 0);
    return `<div class="page-head"><div><div class="eyebrow">YOUR DATA</div><h1>学习数据</h1><p>只保存在当前浏览器；换浏览器、无痕模式或清理站点数据不会保留。</p></div><button type="button" class="btn btn-ghost" data-action="reset-data">清空数据</button></div>
      <div class="stats-grid" style="margin-top:16px">
        <div class="stat-card"><span>客观题已做</span><strong>${attempted.length}<small> / ${objective.length}</small></strong></div>
        <div class="stat-card"><span>客观题正确</span><strong>${correct.length}<small> 题</small></strong></div>
        <div class="stat-card"><span>客观正确率</span><strong>${attempted.length ? Math.round(correct.length / attempted.length * 100) : 0}<small>%</small></strong></div>
        <div class="stat-card"><span>主观题自评</span><strong>${subjective.length}<small> 题</small></strong><small>累计 ${selfTotal} 分</small></div>
      </div>
      <section class="card card-pad" style="margin-top:16px"><div class="eyebrow">BY TOPIC</div><h2 class="section-title" style="font-size:24px">专题完成度</h2>
        <div class="topic-stat-list">${DATA.topics.map((t) => {
          const qs = topicQuestions(t.id);
          const done = qs.filter((q) => isObjective(q.type) ? state.answers[q.id] : state.self[q.id] !== undefined).length;
          const pct = qs.length ? Math.round(done / qs.length * 100) : 0;
          return `<div class="topic-stat"><div>${escapeHtml(t.title)}<div class="bar"><span style="width:${pct}%"></span></div></div><b>${done}/${qs.length}</b></div>`;
        }).join("")}</div>
      </section>
      <section class="card card-pad" style="margin-top:16px"><div class="eyebrow">NEXT</div><h2 class="section-title" style="font-size:23px">下一步建议</h2><p class="section-sub" style="margin-top:5px">先把选择题正确率提到 80% 以上；再按专题做分析和计算，最后把主接线/二次回路自己画一遍。不要只看答案。</p><div class="paper-actions"><button type="button" class="btn btn-primary" data-action="start-type" data-type="choice">刷选择题</button><button type="button" class="btn" data-action="start-type" data-type="analysis">练主接线分析</button><button type="button" class="btn" data-action="start-type" data-type="drawing">练画图/设计</button><button type="button" class="btn btn-ghost" data-nav="paper">做模拟卷</button></div></section>`;
  }

  /* ----------------------------- counts ------------------------------ */
  function countByType() {
    const counts = {};
    for (const q of DATA.questions) counts[q.type] = (counts[q.type] || 0) + 1;
    counts.drawing = (counts.design || 0) + (counts.secondary || 0);
    return counts;
  }

  /* ----------------------------- events ------------------------------ */
  document.addEventListener("click", (event) => {
    const nav = event.target.closest("[data-nav]");
    if (nav) {
      event.preventDefault();
      navigate(nav.dataset.nav);
      return;
    }
    const topic = event.target.closest("[data-topic]");
    if (topic) {
      ui.topic = topic.dataset.topic;
      navigate(`knowledge/${ui.topic}`);
      return;
    }
    const paper = event.target.closest("[data-paper]");
    if (paper) {
      ui.paperAnswers = false;
      navigate(`paper/${paper.dataset.paper}`);
      return;
    }
    const actionEl = event.target.closest("[data-action]");
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    if (action === "start-type") {
      startPractice(actionEl.dataset.type, "all");
    } else if (action === "start-topic") {
      startPractice("all", actionEl.dataset.topic);
    } else if (action === "begin-practice") {
      const select = document.querySelector("[data-practice-topic]");
      const topic = select ? select.value : ui.filterTopic;
      startPractice(ui.filterType || "choice", topic || "all");
    } else if (action === "restart-practice") {
      const s = ui.session;
      if (s?.paperId) startPaperPractice(s.paperId);
      else if (s) startPractice(s.type || "all", s.topic || "all");
      else startPractice(ui.filterType || "choice", ui.filterTopic || "all");
    } else if (action === "do-paper") {
      startPaperPractice(actionEl.dataset.paperId);
    } else if (action === "draw-mode") {
      ui.drawMode = actionEl.dataset.mode || "pen";
      render({ preserveScroll: true });
    } else if (action === "clear-draw") {
      const q = currentQuestion();
      if (q) {
        delete state.drawings[q.id];
        saveState();
        render({ preserveScroll: true });
        toast("画布已清空");
      }
    } else if (action === "filter-type") {
      ui.filterType = actionEl.dataset.type;
      render();
    } else if (action === "pick-option") {
      const q = currentQuestion();
      if (!q || ui.session?.answers[q.id]) return;
      const value = actionEl.dataset.value;
      if (q.type === "multi") {
        const set = new Set((ui.pending || "").split(""));
        if (set.has(value)) set.delete(value); else set.add(value);
        ui.pending = [...set].sort().join("");
      } else {
        ui.pending = value;
      }
      render({ preserveScroll: true });
    } else if (action === "submit-answer") {
      submitAnswer();
    } else if (action === "reveal-answer") {
      revealAnswer();
    } else if (action === "next-question") {
      nextQuestion();
    } else if (action === "prev-question") {
      prevQuestion();
    } else if (action === "skip-question") {
      nextQuestion();
    } else if (action === "exit-practice") {
      ui.session = null;
      ui.pending = "";
      navigate("practice");
    } else if (action === "toggle-paper-answers") {
      ui.paperAnswers = !ui.paperAnswers;
      render({ preserveScroll: true });
    } else if (action === "print-paper") {
      window.print();
    } else if (action === "reset-data") {
      if (window.confirm("确定清空本浏览器的做题/自评数据？")) {
        state = emptyState();
        saveState();
        ui.session = null;
        render();
        toast("已清空");
      }
    }
  });

  document.addEventListener("input", (event) => {
    if (event.target.matches("[data-practice-input], [data-practice-textarea]")) {
      ui.pending = event.target.value;
    }
  });
  document.addEventListener("change", (event) => {
    if (event.target.matches("[data-practice-topic]")) {
      ui.filterTopic = event.target.value;
      render({ preserveScroll: true });
    }
    if (event.target.matches("[data-self-score]")) {
      const id = event.target.dataset.selfScore;
      const q = qById(id);
      if (!q) return;
      const value = Math.max(0, Math.min(pointsFor(q), Number(event.target.value) || 0));
      state.self[id] = value;
      saveState();
      toast(`已记录自评 ${value} / ${pointsFor(q)} 分`);
      render({ preserveScroll: true });
    }
  });
  window.addEventListener("hashchange", () => render());

  render();
})();
