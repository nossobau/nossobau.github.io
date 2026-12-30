"use strict";
/* Notas: lista à esquerda, editor à direita. No celular, uma tela de cada vez. */
const ICONE_NOTA = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6M18.4 3.6a2 2 0 0 1 2.8 2.8L13 14.6 9.5 15.5l.9-3.5z"/></svg>';
const ICONE_PINO = '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 2h8l-1 7 4 4v2h-6v7h-2v-7H5v-2l4-4z"/></svg>';
const Notas = (() => {
  const LISTA = "id,titulo,previa,pasta_id,fixada,apagada_em,atualizado_em,criado_em,criado_por";
  const ed = $("editor");
  let filtro = "todas", notas = [], pastas = [], atual = null, veioDe = null, rodadaN = 0, novaId = null, relogioN;

  /* ---------- texto seguro: só passam estas marcas, sem nenhum atributo ---------- */
  const PASSA = { B: "b", STRONG: "b", I: "i", EM: "i", U: "u", S: "s", STRIKE: "s", DEL: "s", H1: "h2", H2: "h2", H3: "h2", H4: "h2", DIV: "div", P: "div", BLOCKQUOTE: "div", UL: "ul", OL: "ol", LI: "li", BR: "br" };
  const FORA = /^(SCRIPT|STYLE|TEMPLATE|IFRAME|OBJECT|SVG|MATH|HEAD|TITLE|NOSCRIPT)$/i;
  function limpar(de, para) {
    for (const c of de.childNodes) {
      if (c.nodeType === 3) { para.append(c.data); continue; }
      if (c.nodeType !== 1 || FORA.test(c.tagName)) continue;
      const nome = PASSA[c.tagName];
      if (!nome || (nome === "b" && /^(normal|400)$/.test(c.style.fontWeight))) { limpar(c, para); continue; }
      const n = document.createElement(nome);
      if (nome === "ul" && c.hasAttribute("data-lista")) n.setAttribute("data-lista", "");
      if (nome === "li" && c.hasAttribute("data-ok")) n.setAttribute("data-ok", "");
      limpar(c, n); para.append(n);
    }
    return para;
  }
  const deHtml = h => limpar(new DOMParser().parseFromString(h, "text/html").body, document.createElement("div"));
  function emTexto(raiz) {
    let s = "";
    (function v(n) {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) s += c.data.replace(/[\s\u00a0]+/g, " ");
        else if (c.tagName === "BR") s += "\n";
        else { const b = /^(DIV|H2|LI|UL|OL)$/.test(c.tagName); if (b && s && !s.endsWith("\n")) s += "\n"; v(c); if (b && !s.endsWith("\n")) s += "\n"; }
      }
    })(raiz);
    return s.trim();
  }

  /* ---------- rascunho no aparelho: nada se perde se a internet cair ---------- */
  const chave = id => "nota:" + id;
  const guardar = n => { try { localStorage.setItem(chave(n.id), JSON.stringify({ c: n.conteudo, t: n.texto, v: n.versao, p: n.pasta_id, nova: n.nova, dono: usuario.id })); } catch {} };
  const lerRascunho = id => { try { const r = JSON.parse(localStorage.getItem(chave(id))); return r && r.dono === usuario.id ? r : null; } catch { return null; } };
  const soltar = id => { try { localStorage.removeItem(chave(id)); } catch {} };

  /* ---------- salvar ---------- */
  function status(n) {
    if (n !== atual) return;
    $("nStatus").textContent = n.apagada_em ? "" : n.falhou ? "Sem salvar. Tentando de novo…" : n.sujo || n.indo ? "Salvando…" : n.salvou ? "Salvo" : "";
  }
  function mudou() {
    const n = atual; if (!n || n.apagada_em) return;
    const d = limpar(ed, document.createElement("div"));
    n.conteudo = d.innerHTML; n.texto = emTexto(d); n.sujo = true; n.falhou = false;
    ed.classList.toggle("vazia", !ed.textContent && !ed.querySelector("li"));
    guardar(n); naLista(n); status(n);
    clearTimeout(n.relogio); n.relogio = setTimeout(() => salvar(n), 800);
  }
  function salvar(n = atual) {
    if (!n || !n.sujo) return Promise.resolve();
    clearTimeout(n.relogio);
    return n.indo ||= (async () => {
      try {
        while (n.sujo) {
          if (n.nova && !n.texto) { soltar(n.id); n.sujo = false; break; }
          if (n.conteudo.length > 200000) throw { grande: true };
          n.sujo = false;
          const env = { conteudo: n.conteudo, texto: n.texto.slice(0, 200000) };
          n.enviado = env.conteudo;
          let r;
          if (n.nova) {
            r = await sb.from("notas").insert({ id: n.id, pasta_id: n.pasta_id, ...env }).select("versao,atualizado_em,criado_em,criado_por");
            if (r.error && r.error.code === "23505") r = { data: [] }; // já tinha chegado
            else if (r.error && r.error.code === "23503") { n.pasta_id = null; n.sujo = true; avisar("A pasta foi excluída. A nota ficou sem pasta."); continue; }
          } else r = await sb.from("notas").update(env).eq("id", n.id).eq("versao", n.versao).is("apagada_em", null).select("versao,atualizado_em,criado_em,criado_por");
          const l = certo(r);
          if (l.length) { Object.assign(n, l[0], { nova: false, salvou: true }); continue; }
          // Nada gravado: ou a resposta anterior se perdeu, ou outra pessoa editou no meio
          const [s] = certo(await sb.from("notas").select("conteudo,versao,atualizado_em,criado_em,criado_por,apagada_em").eq("id", n.id));
          n.sujo = true;
          if (s && !s.apagada_em && (s.conteudo === n.enviado || s.conteudo === n.anterior)) { n.nova = false; n.versao = s.versao; n.criado_por = s.criado_por; n.criado_em = s.criado_em; if (s.conteudo === n.conteudo) n.sujo = false; continue; }
          virarCopia(n);
        }
        n.anterior = n.enviado; n.falhou = false;
        if (!n.sujo) soltar(n.id);
      } catch (e) {
        n.sujo = true; n.falhou = true;
        if (e.grande) avisar("Esta nota ficou grande demais. Divida em duas."); else n.relogio = setTimeout(() => salvar(n), 6000);
      } finally { n.indo = null; }
      if (!n.sujo) naLista(n);
      status(n);
    })();
  }
  function virarCopia(n) {
    soltar(n.id); const era = n.id;
    Object.assign(n, { id: crypto.randomUUID(), nova: true, versao: 1, criado_por: usuario.id, criado_em: new Date().toISOString(), fixada: false });
    guardar(n);
    if (n === atual) { history.replaceState(null, "", "#n=" + filtro + "/" + n.id); avisar("Outra pessoa mudou esta nota. A sua versão virou uma nota separada."); }
    listar(); return era;
  }

  /* ---------- lista ---------- */
  function naLista(n) {
    if (n.nova && !n.texto) return;
    const i = n.texto.indexOf("\n"), t = i < 0 ? n.texto : n.texto.slice(0, i), p = i < 0 ? "" : n.texto.slice(i + 1, i + 200);
    let x = notas.find(a => a.id === n.id);
    if (!x) notas.push(x = { id: n.id, pasta_id: n.pasta_id, fixada: false, apagada_em: null, criado_por: usuario.id, criado_em: new Date().toISOString() });
    x.titulo = t; x.previa = p; x.atualizado_em = n.sujo ? new Date().toISOString() : n.atualizado_em || x.atualizado_em;
    pintar();
  }
  const dia = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
  function grupo(n) {
    if (n.fixada && !n.apagada_em) return "Fixadas";
    const q = Math.round((dia(Date.now()) - dia(n.atualizado_em)) / 864e5);
    if (q <= 0) return "Hoje"; if (q === 1) return "Ontem"; if (q <= 7) return "7 dias anteriores"; if (q <= 30) return "30 dias anteriores";
    const d = new Date(n.atualizado_em), m = d.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
    return m[0].toUpperCase() + m.slice(1);
  }
  function dataCurta(d) {
    const x = new Date(d), q = Math.round((dia(Date.now()) - dia(d)) / 864e5);
    return q <= 0 ? x.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : q === 1 ? "Ontem" : x.toLocaleDateString("pt-BR");
  }
  const nomePasta = id => (pastas.find(p => p.id === id) || {}).nome;
  const cabe = (n, f) => f === "apagadas" ? !!n.apagada_em : !n.apagada_em && (f === "todas" || (f === "soltas" ? !n.pasta_id : n.pasta_id === f));
  const ordem = (a, b) => (b.fixada && !b.apagada_em) - (a.fixada && !a.apagada_em) || (a.atualizado_em < b.atualizado_em ? 1 : -1);
  async function listar() {
    const r = ++rodadaN;
    try {
      let q = sb.from("notas").select(LISTA);
      if (termo) q = q.ilike("texto", "%" + termo.replace(/[\\%_]/g, "\\$&") + "%");
      const [ns, ps] = await Promise.all([q.order("atualizado_em", { ascending: false }).limit(1000).then(certo), sb.from("pastas").select("id,nome,pai_id").order("nome").limit(1000).then(certo)]);
      if (r !== rodadaN) return;
      notas = ns; pastas = ps; $("nErro").hidden = true;
      if (atual && !atual.apagada_em && atual.texto && !termo && (atual.nova || atual.sujo)) naLista(atual);
      if (/^[0-9a-f-]{36}$/.test(filtro) && !nomePasta(filtro)) { filtro = "todas"; }
      pintar();
    } catch (e) { if (r === rodadaN) { $("nErro").textContent = explicar(e); $("nErro").hidden = false; } }
  }
  function pintar() {
    if (!emNotas) return;
    const s = $("nFiltro"), conta = f => notas.filter(n => cabe(n, f)).length, op = (v, t) => el("option", { value: v, textContent: t + " (" + conta(v) + ")" });
    if (document.activeElement !== s) {
      s.replaceChildren(op("todas", "Todas as notas"), op("soltas", "Sem pasta"));
      const g = el("optgroup", { label: "Pastas" });
      const ramo = (pai, nivel) => pastas.filter(p => p.pai_id === pai).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true })).forEach(p => { g.append(op(p.id, "\u2003".repeat(nivel) + p.nome)); ramo(p.id, nivel + 1); });
      ramo(null, 0); if (g.children.length) s.append(g);
      s.append(op("apagadas", "Apagadas")); s.value = filtro;
    }
    $("nPasta").hidden = !nomePasta(filtro);
    const vis = notas.filter(n => cabe(n, filtro)).sort(ordem), L = $("nLista"), topo = L.scrollTop, foco = document.activeElement?.dataset?.id;
    L.replaceChildren(); let g = "";
    for (const n of vis) {
      const novo = grupo(n); if (novo !== g) L.append(el("h2", { className: "sec", textContent: g = novo }));
      const b = el("button", { className: "nItem", onclick: () => { location.hash = "#n=" + filtro + "/" + n.id; } },
        el("span", { className: "nTit", textContent: n.titulo || "Nova nota" }),
        el("span", { className: "nPrev" }, el("time", { textContent: dataCurta(n.atualizado_em) }), " " + (n.previa || "Sem mais texto")),
        filtro === "todas" || filtro === "apagadas" || termo ? el("span", { className: "nOnde", textContent: nomePasta(n.pasta_id) || "Sem pasta" }) : null);
      b.dataset.id = n.id; if (atual && atual.id === n.id) b.setAttribute("aria-current", "true");
      L.append(b); if (foco === n.id) b.focus();
    }
    if (!vis.length) L.append(el("p", { className: "nNada", textContent: termo ? "Nenhuma nota com esse texto." : filtro === "apagadas" ? "Nenhuma nota apagada." : "Nenhuma nota aqui ainda." }));
    L.scrollTop = topo;
  }
  $("nFiltro").onchange = e => { location.hash = "#n=" + e.target.value; };
  $("nPasta").onclick = () => irPara(filtro);

  /* ---------- editor ---------- */
  const VAZIO = "<div><br></div>";
  function montar(n) {
    atual = n; ed.replaceChildren(...deHtml(n.conteudo || VAZIO).childNodes);
    const ver = !!n.apagada_em; ed.contentEditable = ver ? "false" : "true";
    ed.classList.toggle("vazia", !ed.textContent && !ed.querySelector("li"));
    $("nBarra").hidden = ver; $("nApagada").hidden = !ver; $("nRestaurar").hidden = $("nExcluir").hidden = true;
    if (ver) { $("nRestaurar").hidden = !meu(n); $("nExcluir").hidden = !admin; }
    $("nQuando").textContent = new Date(n.atualizado_em || Date.now()).toLocaleString("pt-BR", { dateStyle: "long", timeStyle: "short" }) + " · " + (nomePasta(n.pasta_id) || "Sem pasta");
    $("nPapel").hidden = false; $("nEscolha").hidden = true; $("app").classList.add("editando"); $("nRola").scrollTop = 0; status(n); pintar();
  }
  const meu = n => admin || n.nova || n.criado_por === usuario.id;
  function fechar() { salvar(); atual = null; $("nPapel").hidden = true; $("nEscolha").hidden = false; $("app").classList.remove("editando"); }
  async function abrir(id) {
    if (atual && atual.id === id) return pintar();
    fechar(); const r = rodada;
    const ras = lerRascunho(id);
    if (id === novaId || (ras && ras.nova)) {
      const p = ras ? ras.p : /^[0-9a-f-]{36}$/.test(filtro) ? filtro : null;
      montar({ id, nova: true, versao: 1, conteudo: ras ? ras.c : "", texto: ras ? ras.t : "", pasta_id: p, sujo: !!ras });
      if (ras) salvar(); return;
    }
    try {
      const [n] = certo(await sb.from("notas").select("id,conteudo,texto,versao,pasta_id,fixada,apagada_em,atualizado_em,criado_em,criado_por").eq("id", id));
      if (r !== rodada) return;
      if (!n) { soltar(id); avisar("Esta nota não existe mais."); location.hash = "#n=" + filtro; return; }
      if (ras && ras.c !== n.conteudo && !n.apagada_em) { Object.assign(n, { conteudo: ras.c, texto: ras.t, versao: ras.v, sujo: true }); } else soltar(id);
      if (!pastas.length) await listar();
      if (r !== rodada) return;
      montar(n); if (n.sujo) salvar(n);
    } catch (e) { if (r === rodada) { avisar(explicar(e)); location.hash = "#n=" + filtro; } }
  }
  function nova(pasta) {
    if (atual && atual.nova && !atual.texto && emNotas) return ed.focus();
    const f = pasta || (emNotas && filtro !== "apagadas" ? filtro : "todas");
    if (!emNotas) veioDe = location.hash || "#";
    novaId = crypto.randomUUID(); termo = ""; $("busca").value = "";
    history.pushState(null, "", "#n=" + f + "/" + novaId); rota();
    ed.focus(); const s = getSelection(); s.selectAllChildren(ed.firstChild); s.collapseToStart();
  }
  $("nNova").onclick = () => nova(); $("nNova2").onclick = () => nova();
  $("nVoltar").onclick = () => { const v = veioDe; veioDe = null; location.hash = v || "#n=" + filtro; };

  document.execCommand("defaultParagraphSeparator", false, "div");
  const noLi = () => { let n = getSelection().anchorNode; while (n && n !== ed) { if (n.nodeName === "LI") return n; n = n.parentNode; } return null; };
  const bloco = () => { let n = getSelection().anchorNode; while (n && n.parentNode !== ed) n = n.parentNode; return n; };
  function comando(c) {
    ed.focus();
    if (c === "titulo") document.execCommand("formatBlock", false, bloco()?.nodeName === "H2" ? "div" : "h2");
    else if (c === "check") {
      let li = noLi();
      if (li && li.parentNode.hasAttribute("data-lista")) document.execCommand("insertUnorderedList");
      else { if (!li || li.parentNode.nodeName !== "UL") document.execCommand("insertUnorderedList"); li = noLi(); if (li) li.parentNode.setAttribute("data-lista", ""); }
    } else {
      const li = noLi(), eraCheck = c === "insertUnorderedList" && li && li.parentNode.hasAttribute("data-lista");
      if (eraCheck) { li.parentNode.removeAttribute("data-lista"); li.parentNode.querySelectorAll("[data-ok]").forEach(x => x.removeAttribute("data-ok")); } else document.execCommand(c);
    }
    mudou(); acesos();
  }
  $("nBarra").onmousedown = e => { if (e.target.closest("[data-c]")) e.preventDefault(); }; // não perde a seleção do texto
  $("nBarra").onclick = e => { const b = e.target.closest("[data-c]"); if (b) comando(b.dataset.c); };
  function acesos() {
    if (!atual || !ed.contains(getSelection().anchorNode)) return;
    const li = noLi(), ck = !!li && li.parentNode.hasAttribute("data-lista"), v = { titulo: bloco()?.nodeName === "H2", check: ck, insertUnorderedList: !!li && !ck && li.parentNode.nodeName === "UL", insertOrderedList: !!li && li.parentNode.nodeName === "OL" };
    $("nBarra").querySelectorAll("[data-c]").forEach(b => { const c = b.dataset.c; b.setAttribute("aria-pressed", c in v ? v[c] : document.queryCommandState(c)); });
  }
  document.addEventListener("selectionchange", acesos);
  ed.oninput = e => {
    if (!ed.firstElementChild) { document.execCommand("formatBlock", false, "div"); if (!ed.firstChild) ed.innerHTML = VAZIO; }
    if (e.inputType === "insertParagraph") { const li = noLi(); if (li && !li.textContent) li.removeAttribute("data-ok"); }
    mudou();
  };
  const marca = e => { const li = e.target.closest?.("ul[data-lista]>li"); return li && !atual?.apagada_em && e.clientX - li.getBoundingClientRect().left < 34 ? li : null; };
  ed.onmousedown = e => { if (marca(e)) e.preventDefault(); };
  ed.onclick = e => { const li = marca(e); if (li) { li.toggleAttribute("data-ok"); mudou(); } };
  ed.onkeydown = e => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { const li = noLi(); if (li?.parentNode.hasAttribute("data-lista")) { e.preventDefault(); li.toggleAttribute("data-ok"); mudou(); } }
    if (e.key === "Tab" && noLi()) { e.preventDefault(); document.execCommand(e.shiftKey ? "outdent" : "indent"); const li = noLi(), pai = li?.parentNode.parentNode.closest?.("ul"); if (pai?.hasAttribute("data-lista") && li.parentNode.nodeName === "UL") li.parentNode.setAttribute("data-lista", ""); mudou(); }
  };
  ed.onpaste = e => {
    e.preventDefault(); e.stopPropagation(); const d = e.clipboardData, h = d.getData("text/html"), t = d.getData("text/plain");
    if (!h && !t) { if (d.files.length) avisar("A nota aceita só texto. Envie fotos e arquivos pela pasta."); return; }
    if (h) { const x = deHtml(h); if (x.textContent.trim()) return void document.execCommand("insertHTML", false, x.innerHTML); }
    document.execCommand("insertText", false, t);
  };
  ed.ondrop = e => { if (!e.dataTransfer.types.includes("Files")) { e.preventDefault(); const t = e.dataTransfer.getData("text/plain"); if (t) document.execCommand("insertText", false, t); } };

  /* ---------- ações ---------- */
  async function mexer(n, campos, aviso) {
    await salvar(); if (atual && atual.id === n.id && atual.sujo) return avisar("Espere a nota salvar e tente de novo.");
    try { feito(await sb.from("notas").update(campos).eq("id", n.id).select("id")); if (atual && atual.id === n.id) Object.assign(atual, campos); if (aviso) avisar(aviso); return true; } catch (e) { avisar(explicar(e)); }
  }
  $("nMais").onclick = () => {
    const n = atual; if (!n) return;
    if (n.nova && !n.texto) return avisar("Escreva algo primeiro.");
    const it = [[n.fixada ? "Desafixar" : "Fixar no topo", async () => { if (await mexer(n, { fixada: !n.fixada })) listar(); }]];
    if (meu(n)) it.push(["Mover para outra pasta", async () => { await salvar(); if (n.sujo) return avisar("Espere a nota salvar e tente de novo."); mover("notas", { id: n.id, nome: n.texto.split("\n")[0].slice(0, 60) || "Nova nota", pasta_id: n.pasta_id }); }],
      ["Apagar", async () => { if (await mexer(n, { apagada_em: new Date().toISOString() }, "A nota foi para Apagadas.")) { atual = null; $("nVoltar").onclick(); listar(); } }, true]);
    abrirMenu($("nMais"), it);
  };
  $("nRestaurar").onclick = async () => { const n = atual; if (await mexer(n, { apagada_em: null }, "Nota restaurada.")) { atual = null; location.hash = "#n=" + (n.pasta_id || "todas") + "/" + n.id; listar(); } };
  $("nExcluir").onclick = () => { const n = atual; janela("Excluir esta nota de vez?", el("p", { textContent: "Ela some para todo mundo e não dá para recuperar." }), "Excluir nota", async () => { feito(await sb.from("notas").delete().eq("id", n.id).select("id")); atual = null; location.hash = "#n=apagadas"; }, true); };

  addEventListener("beforeunload", e => { if (atual && (atual.sujo || atual.indo)) { salvar(); e.preventDefault(); } });
  document.addEventListener("visibilitychange", () => { if (document.hidden) salvar(); });

  return {
    nova,
    cartao: n => el("button", { className: "nCartao", onclick: () => { veioDe = location.hash || "#"; location.hash = "#n=" + (n.pasta_id || "todas") + "/" + n.id; } },
      el("span", { className: "nTit" }, n.fixada ? el("span", { className: "nPino", innerHTML: ICONE_PINO, title: "Fixada" }) : null, n.titulo || "Nova nota"),
      el("span", { className: "nTrecho", textContent: n.previa || "Sem mais texto" }), el("span", { className: "quando", textContent: quando(n.atualizado_em) })),
    mostrar(f, id) { filtro = f; if (id) abrir(id); else fechar(); pintar(); listar(); },
    depoisDaJanela() { // a nota aberta pode ter mudado de pasta
      const n = atual; if (!n || n.nova) return listar();
      sb.from("notas").select("pasta_id").eq("id", n.id).then(async r => { if (r.data?.[0]) n.pasta_id = r.data[0].pasta_id; await listar(); if (n === atual) $("nQuando").textContent = $("nQuando").textContent.split(" · ")[0] + " · " + (nomePasta(n.pasta_id) || "Sem pasta"); });
    },
    fechar, salvar
  };
})();
