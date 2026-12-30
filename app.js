"use strict";
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...filhos) => { const e = Object.assign(document.createElement(tag), props); e.append(...filhos.filter(f => f != null)); return e; };
const BALDE = "familia", POR_PAGINA = 60;
const TIPOS = { "image/png": ["png"], "image/jpeg": ["jpg", "jpeg"], "video/mp4": ["mp4"], "application/pdf": ["pdf"] };
const cfg = window.CONFIG || {};
const linkDeSenha = /type=(recovery|invite)/.test(location.hash);
const linkVencido = /error_code=|error=/.test(location.hash);

let sb, admin = false, usuario = null, pastaAtual = null, trilha = [], termo = "", pagina = 0, rodada = 0, definindoSenha = linkDeSenha, emNotas = false;
let modo = "grade";
try { modo = localStorage.getItem("modo") || "grade"; } catch {}

/* ---------- apoio ---------- */
const tamanho = b => b >= 1048576 ? (b / 1048576).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB";
const data = d => new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const rel = new Intl.RelativeTimeFormat("pt-BR");
function quando(d) {
  const s = (Date.now() - new Date(d)) / 1000;
  for (const [u, n] of [["year", 31536000], ["month", 2592000], ["day", 86400], ["hour", 3600], ["minute", 60]]) if (s >= n) return rel.format(-Math.floor(s / n), u).replace(/ /g, "\u00a0");
  return "agora";
}
const ICONE_PASTA = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 14l1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/></svg>';
let relogio;
function avisar(t) {
  const a = $("aviso"); a.textContent = t;
  try { a.hidePopover(); } catch {}
  a.showPopover(); clearTimeout(relogio); relogio = setTimeout(() => a.hidePopover(), 5000);
}
function explicar(e) {
  const m = (e && (e.message || e.error_description)) || "";
  if (e && e.code === "23505") return "Já existe uma pasta com esse nome aqui.";
  if (e && e.code === "23503") return "Esta pasta ainda tem coisas dentro. Mova ou exclua o conteúdo primeiro.";
  if (/dela mesma/.test(m)) return m;
  if (/fetch|network|load failed/i.test(m)) return "Sem conexão com o servidor. Confira a internet e tente de novo.";
  if (/row-level|permission|not authorized/i.test(m) || (e && e.code === "42501")) return "Você não tem permissão para fazer isso.";
  return "Não deu certo. Tente de novo em instantes.";
}
const certo = r => { if (r.error) throw r.error; return r.data; };
// Só considera feito se o banco devolver a linha alterada
const feito = r => { const d = certo(r); if (!d.length) throw { message: "permission" }; return d; };

/* ---------- claro e escuro ---------- */
function pintarTema() {
  const b = $("tema"), claro = document.documentElement.dataset.tema === "claro"; if (!b) return;
  const t = claro ? "Mudar para o modo escuro" : "Mudar para o modo claro";
  b.title = t; b.setAttribute("aria-label", t);
  b.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (claro ? '<path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/>' : '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>') + "</svg>";
  document.querySelector("meta[name=theme-color]").content = claro ? "#F6F7F9" : "#0E1014";
}
if ($("tema")) $("tema").onclick = () => {
  const r = document.documentElement, claro = r.dataset.tema !== "claro";
  if (claro) r.dataset.tema = "claro"; else delete r.dataset.tema;
  try { localStorage.setItem("tema", claro ? "claro" : "escuro"); } catch {}
  pintarTema();
};
pintarTema();

/* ---------- entrada ---------- */
function msgEntrada(t, ok) { const m = $("msgEntrada"); m.hidden = !t; m.textContent = t || ""; m.className = ok ? "ok" : "erro"; }
function mostrarEntrada(qual) {
  $("app").hidden = true; $("entrada").hidden = false;
  $("fLogin").hidden = qual !== "login"; $("fSenha").hidden = qual !== "senha"; $("sairBloq").hidden = qual !== "bloqueado";
}
$("fLogin").onsubmit = async e => {
  e.preventDefault(); msgEntrada();
  const b = e.submitter || $("fLogin").querySelector(".forte"); b.disabled = true; b.textContent = "Entrando…";
  const { error } = await sb.auth.signInWithPassword({ email: $("email").value.trim(), password: $("senha").value });
  b.disabled = false; b.textContent = "Entrar";
  if (error) return msgEntrada(error.status === 400 ? "E-mail ou senha incorretos." : error.status === 429 ? "Muitas tentativas. Espere alguns minutos." : explicar(error));
  $("senha").value = ""; abrirApp();
};
$("esqueci").onclick = async () => {
  if (!$("email").reportValidity()) return;
  const { error } = await sb.auth.resetPasswordForEmail($("email").value.trim(), { redirectTo: location.origin + location.pathname });
  error ? msgEntrada(error.status === 429 ? "Muitos pedidos. Espere alguns minutos." : explicar(error)) : msgEntrada("Se este e-mail estiver cadastrado, o link para trocar a senha chega em instantes.", true);
};
$("fSenha").onsubmit = async e => {
  e.preventDefault(); msgEntrada();
  const { error } = await sb.auth.updateUser({ password: $("nova").value });
  if (error) return msgEntrada(error.code === "same_password" ? "Escolha uma senha diferente da atual." : error.code === "weak_password" ? "Senha fraca. Use mais caracteres, com letras e números." : explicar(error));
  $("nova").value = ""; definindoSenha = false; await abrirApp(); avisar("Senha salva.");
};
async function sair() { if (emNotas) await Notas.salvar(); await sb.auth.signOut({ scope: "local" }); location.replace(location.pathname); }
$("sairBloq").onclick = sair;

async function abrirApp() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { mostrarEntrada("login"); if (linkVencido) msgEntrada("Este link venceu ou já foi usado. Peça outro em “Esqueci minha senha”."); return; }
  if (definindoSenha) return mostrarEntrada("senha");
  usuario = session.user;
  const r = await sb.from("membros").select("papel").eq("user_id", usuario.id);
  if (r.error) { mostrarEntrada("bloqueado"); return msgEntrada(explicar(r.error)); }
  if (!r.data.length) { mostrarEntrada("bloqueado"); return msgEntrada("Sua conta ainda não foi liberada. Peça ao administrador para liberar " + usuario.email + "."); }
  admin = r.data[0].papel === "admin";
  $("entrada").hidden = true; $("app").hidden = false; pintarModo(); rota();
}

/* ---------- navegação ---------- */
const irPara = id => { const h = id ? "#p=" + id : "#"; termo = ""; $("busca").value = ""; if (location.hash === h || (!id && !location.hash)) rota(); else location.hash = h; };
function rota() {
  if (!usuario || $("app").hidden) return;
  const n = $("visaoNotas") && location.hash.match(/^#n=(todas|soltas|apagadas|[0-9a-f-]{36})(?:\/([0-9a-f-]{36}))?$/);
  if (emNotas && !n) Notas.fechar();
  emNotas = !!n;
  if ($("visaoNotas")) {
    $("visaoNotas").hidden = !emNotas; $("visaoArquivos").hidden = emNotas; $("app").classList.toggle("emNotas", emNotas);
    $("abaArq").toggleAttribute("aria-current", !emNotas); $("abaNotas").toggleAttribute("aria-current", emNotas);
    $("busca").placeholder = emNotas ? "Buscar nas notas" : "Buscar por nome";
  }
  if (emNotas) { rodada++; return Notas.mostrar(n[1], n[2]); }
  pastaAtual = (location.hash.match(/^#p=([0-9a-f-]{36})$/) || [])[1] || null;
  carregar();
}
window.addEventListener("hashchange", () => { if (!(emNotas && location.hash.startsWith("#n="))) { termo = ""; $("busca").value = ""; } rota(); });
$("inicio").onclick = () => irPara(null);
let espera;
$("busca").oninput = () => { clearTimeout(espera); espera = setTimeout(() => { termo = $("busca").value.trim(); carregar(); }, 300); };

async function buscarTrilha(id) {
  const t = [];
  while (id && t.length < 50) {
    const [p] = certo(await sb.from("pastas").select("id,nome,pai_id").eq("id", id));
    if (!p) return null;
    t.unshift(p); id = p.pai_id;
  }
  return t;
}
const filtroNome = q => q.ilike("nome", "%" + termo.replace(/[\\%_]/g, "\\$&") + "%");

async function carregar() {
  if (emNotas) return Notas.depoisDaJanela();
  const r = ++rodada; pagina = 0;
  $("pastas").replaceChildren(); if ($("notas")) $("notas").replaceChildren(); $("estado").replaceChildren(); $("mais").hidden = true;
  $("arquivos").className = "grade"; $("arquivos").replaceChildren(...Array.from({ length: 3 }, () => el("div", { className: "osso" })));
  try {
    if (!termo) {
      const t = await buscarTrilha(pastaAtual);
      if (r !== rodada) return;
      if (!t) { avisar("Esta pasta não existe mais."); return irPara(null); }
      trilha = t;
    }
    let q = sb.from("pastas").select("id,nome,pai_id,criado_em");
    q = termo ? filtroNome(q) : pastaAtual ? q.eq("pai_id", pastaAtual) : q.is("pai_id", null);
    let qn = sb.from("notas").select("id,titulo,previa,pasta_id,fixada,atualizado_em").is("apagada_em", null);
    qn = termo ? qn.ilike("texto", "%" + termo.replace(/[\\%_]/g, "\\$&") + "%") : pastaAtual ? qn.eq("pasta_id", pastaAtual) : qn.is("pasta_id", null);
    const [ps, as, ns] = await Promise.all([q.order("nome").limit(500).then(certo), buscarArquivos(), $("notas") ? qn.order("fixada", { ascending: false }).order("atualizado_em", { ascending: false }).limit(200).then(certo) : []]);
    if (r !== rodada) return;
    cabecalho();
    ps.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
    $("pastas").replaceChildren(...ps.map(cartaoPasta));
    $("arquivos").className = modo; $("arquivos").replaceChildren();
    if ($("notas")) $("notas").replaceChildren(...ns.map(Notas.cartao));
    pintarArquivos(as);
    if (!ps.length && !as.length && !ns.length) vazio();
  } catch (e) {
    if (r !== rodada) return;
    cabecalho(); $("arquivos").replaceChildren();
    $("estado").replaceChildren(el("div", { className: "vazio" }, el("h2", { textContent: "Não foi possível carregar" }), el("p", { textContent: explicar(e) }), el("button", { className: "btn", textContent: "Tentar de novo", onclick: carregar })));
  }
}
async function buscarArquivos() {
  let q = sb.from("arquivos").select("id,nome,pasta_id,caminho,miniatura,tipo,tamanho,criado_em");
  q = termo ? filtroNome(q) : pastaAtual ? q.eq("pasta_id", pastaAtual) : q.is("pasta_id", null);
  const de = pagina * POR_PAGINA;
  return certo(await q.order("criado_em", { ascending: false }).order("id").range(de, de + POR_PAGINA));
}
function cabecalho() {
  const t = $("trilha"); t.replaceChildren();
  $("acoes").querySelectorAll(".btn").forEach(b => b.hidden = !!termo);
  if ($("zona")) $("zona").hidden = !!termo;
  if (termo) { t.hidden = false; $("titulo").textContent = "Resultados para “" + termo + "”"; t.append(el("button", { textContent: "Voltar para as pastas", onclick: () => irPara(pastaAtual) })); return; }
  $("titulo").textContent = trilha.length ? trilha[trilha.length - 1].nome : "Todos os arquivos";
  if (trilha.length) {
    t.append(el("button", { textContent: "Todos os arquivos", onclick: () => irPara(null) }));
    trilha.slice(0, -1).forEach(p => t.append("/", el("button", { textContent: p.nome, onclick: () => irPara(p.id) })));
  }
  t.hidden = !trilha.length;
}
function vazio() {
  $("estado").replaceChildren(termo
    ? el("div", { className: "vazio" }, el("h2", { textContent: "Nada com esse nome" }), el("p", { textContent: "Tente uma parte menor do nome." }))
    : el("div", { className: "vazio nova" }, el("h2", { textContent: "Esta pasta está vazia" }), el("p", { textContent: "Envie fotos em PNG ou JPEG, vídeos em MP4 e documentos em PDF, escreva uma nota ou crie uma pasta." }), el("button", { className: "btn forte", textContent: "Enviar arquivos", onclick: () => $("arquivo").click() })));
}
$("mais").onclick = async () => {
  const r = rodada, b = $("mais"); b.disabled = true; pagina++;
  try { const as = await buscarArquivos(); if (r === rodada) pintarArquivos(as); } catch (e) { pagina--; avisar(explicar(e)); }
  b.disabled = false;
};

/* ---------- cartões ---------- */
const tresPontos = '<svg width="22" height="22" fill="currentColor"><circle cx="11" cy="4.5" r="2"/><circle cx="11" cy="11" r="2"/><circle cx="11" cy="17.5" r="2"/></svg>';
const ICONE_DOC = '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5"/></svg>';
const seta = '<svg width="11" height="12" fill="currentColor"><path d="M1 0l10 6-10 6z"/></svg>';
function botaoMenu(nome, itens) {
  const b = el("button", { className: "icone", innerHTML: tresPontos }); b.setAttribute("aria-label", "Opções de " + nome);
  b.onclick = () => abrirMenu(b, itens); return b;
}
function cartaoPasta(p) {
  const abrir = el("button", { className: "abrir", onclick: () => irPara(p.id) }, el("span", { className: "selo", innerHTML: ICONE_PASTA }), el("span", { className: "quando", textContent: quando(p.criado_em), title: "Criada em " + data(p.criado_em) }), el("span", { className: "n", textContent: p.nome }));
  return el("div", { className: "pasta" + (admin ? " tem" : "") }, abrir,
    admin ? botaoMenu(p.nome, [["Renomear", () => renomear("pastas", p)], ["Mover", () => mover("pastas", p)], ["Excluir", () => excluirPasta(p), true]]) : null);
}
function cartaoArquivo(a, mini) {
  const video = a.tipo === "video/mp4", pdf = a.tipo === "application/pdf";
  const abrir = el("button", { className: "abrir", onclick: () => ver(a) }, a.miniatura ? "" : pdf ? el("span", { className: "doc", innerHTML: ICONE_DOC + "<b>PDF</b>" }) : (video ? "Vídeo" : "Imagem"));
  abrir.setAttribute("aria-label", "Abrir " + a.nome);
  if (mini) abrir.append(el("img", { src: mini, alt: "", loading: "lazy", onerror() { this.remove(); } }));
  if (video) abrir.append(el("div", { className: "tag", innerHTML: seta + "<span>Vídeo</span>" }));
  const itens = [["Baixar", () => baixar(a)]];
  if (admin) itens.push(["Renomear", () => renomear("arquivos", a)], ["Mover", () => mover("arquivos", a)], ["Excluir", () => excluirArquivo(a), true]);
  return el("article", { className: "arq" }, abrir, el("div", { className: "pe" },
    el("div", { className: "info" }, el("div", { className: "nome", textContent: a.nome, title: a.nome }), el("div", { className: "meta", textContent: tamanho(a.tamanho) + " · " + quando(a.criado_em), title: "Enviado em " + data(a.criado_em) })),
    botaoMenu(a.nome, itens)));
}
async function pintarArquivos(as) {
  const r = rodada;
  $("mais").hidden = as.length <= POR_PAGINA; as = as.slice(0, POR_PAGINA);
  const minis = {}, caminhos = as.map(a => a.miniatura).filter(Boolean);
  if (caminhos.length) { const { data: ls } = await sb.storage.from(BALDE).createSignedUrls(caminhos, 3600); (ls || []).forEach(l => minis[l.path] = l.signedUrl); }
  if (r === rodada) $("arquivos").append(...as.map(a => cartaoArquivo(a, minis[a.miniatura])));
}
function pintarModo() {
  const b = $("modo"), outro = modo === "grade" ? "lista" : "grade";
  b.setAttribute("aria-label", "Ver em " + outro); b.title = "Ver em " + outro;
  b.innerHTML = '<svg width="22" height="22" fill="currentColor">' + (outro === "lista" ? '<rect x="2" y="4" width="18" height="3" rx="1"/><rect x="2" y="10" width="18" height="3" rx="1"/><rect x="2" y="16" width="18" height="3" rx="1"/>' : '<rect x="2" y="2" width="8" height="8" rx="2"/><rect x="12" y="2" width="8" height="8" rx="2"/><rect x="2" y="12" width="8" height="8" rx="2"/><rect x="12" y="12" width="8" height="8" rx="2"/>') + "</svg>";
}
$("modo").onclick = () => { modo = modo === "grade" ? "lista" : "grade"; try { localStorage.setItem("modo", modo); } catch {} pintarModo(); $("arquivos").className = modo; };

/* ---------- menu e janelas ---------- */
function abrirMenu(b, itens) {
  const m = $("menu");
  m.replaceChildren(...itens.map(([t, f, p]) => el("button", { textContent: t, className: p ? "perigoso" : "", onclick: () => { m.hidePopover(); f(); } })));
  m.showPopover();
  const c = b.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(c.right - w, innerWidth - w - 8)) + "px";
  m.style.top = Math.max(8, c.bottom + h + 8 > innerHeight ? c.top - h - 4 : c.bottom + 4) + "px";
}
window.addEventListener("scroll", () => { try { $("menu").hidePopover(); } catch {} }, { passive: true });
$("conta").onclick = () => abrirMenu($("conta"), [["Trocar senha", () => { definindoSenha = true; msgEntrada(); mostrarEntrada("senha"); }], ["Sair", sair]].concat(podeInstalar() ? [["Instalar aplicativo", instalar]] : []).reverse().sort((a, b) => (a[0] === "Sair") - (b[0] === "Sair")));

// Abre a janela, roda a ação e só fecha se der certo
function janela(titulo, corpo, rotulo, acao, perigo) {
  const d = $("janela"), f = $("fJanela");
  const erro = el("p", { className: "erro", hidden: true }); erro.setAttribute("role", "alert");
  const ok = el("button", { className: "btn " + (perigo ? "perigo" : "forte"), textContent: rotulo });
  f.replaceChildren(el("h2", { textContent: titulo }), corpo, erro, el("div", { className: "fim" }, el("button", { type: "button", className: "btn", textContent: "Cancelar", onclick: () => d.close() }), ok));
  f.onsubmit = async e => {
    e.preventDefault(); if (ok.disabled) return; ok.disabled = true; erro.hidden = true;
    try { await acao(); d.close(); carregar(); } catch (x) { erro.textContent = explicar(x); erro.hidden = false; }
    ok.disabled = false;
  };
  d.showModal();
}
function campoNome(v, max) {
  const i = el("input", { type: "text", id: "cNome", value: v, maxLength: max, required: true, autocomplete: "off" });
  return [el("div", {}, el("label", { htmlFor: "cNome", textContent: "Nome" }), i), i];
}
if ($("novaNota")) $("novaNota").onclick = () => Notas.nova(pastaAtual);
$("novaPasta").onclick = () => {
  const [c, i] = campoNome("", 120), pai = pastaAtual;
  janela("Nova pasta", c, "Criar pasta", async () => { if (!i.value.trim()) throw {}; certo(await sb.from("pastas").insert({ nome: i.value.trim(), pai_id: pai })); });
  i.focus();
};
function renomear(tabela, x) {
  // Em arquivos, a extensão fica fixa para o download continuar abrindo
  const ext = tabela === "arquivos" ? (x.nome.match(/\.[^.]+$/) || [""])[0] : "";
  const [c, i] = campoNome(x.nome.slice(0, x.nome.length - ext.length), tabela === "arquivos" ? 190 : 120);
  janela("Renomear", c, "Salvar", async () => { if (!i.value.trim()) throw {}; feito(await sb.from(tabela).update({ nome: i.value.trim() + ext }).eq("id", x.id).select("id")); });
  i.select();
}
async function mover(tabela, x) {
  try {
    const todas = [];
    for (let de = 0; ; de += 1000) { const l = certo(await sb.from("pastas").select("id,nome,pai_id").order("id").range(de, de + 999)); todas.push(...l); if (l.length < 1000) break; }
    const s = el("select", { id: "cDestino" }), atual = tabela === "pastas" ? x.pai_id : x.pasta_id;
    s.append(el("option", { value: "", textContent: "Todos os arquivos" }));
    const ramo = (pai, nivel) => todas.filter(p => p.pai_id === pai && !(tabela === "pastas" && p.id === x.id)).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true })).forEach(p => { s.append(el("option", { value: p.id, textContent: "\u2003".repeat(nivel) + p.nome })); ramo(p.id, nivel + 1); });
    ramo(null, 1); s.value = atual || "";
    janela("Mover “" + x.nome + "”", el("div", {}, el("label", { htmlFor: "cDestino", textContent: "Para onde" }), s), "Mover", async () =>
      feito(await sb.from(tabela).update({ [tabela === "pastas" ? "pai_id" : "pasta_id"]: s.value || null }).eq("id", x.id).select("id")));
  } catch (e) { avisar(explicar(e)); }
}
function excluirPasta(p) {
  janela("Excluir a pasta “" + p.nome + "”?", el("p", { textContent: "Só dá para excluir uma pasta vazia." }), "Excluir pasta", async () => feito(await sb.from("pastas").delete().eq("id", p.id).select("id")), true);
}
function excluirArquivo(a) {
  janela("Excluir “" + a.nome + "”?", el("p", { textContent: "O arquivo some para todo mundo e não dá para recuperar." }), "Excluir arquivo", async () => {
    certo(await sb.storage.from(BALDE).remove([a.caminho, a.miniatura].filter(Boolean)));
    feito(await sb.from("arquivos").delete().eq("id", a.id).select("id"));
  }, true);
}

/* ---------- ver e baixar ---------- */
async function ver(a) {
  const v = $("visor"), p = $("palco"); $("vNome").textContent = a.nome; p.replaceChildren("Carregando…"); $("vBaixar").onclick = () => baixar(a); v.showModal();
  const marca = v.marca = {};
  const { data: d, error } = await sb.storage.from(BALDE).createSignedUrl(a.caminho, 3600);
  if (v.marca !== marca || !v.open) return;
  if (error) return p.replaceChildren(explicar(error));
  const falhou = () => p.replaceChildren("Não foi possível mostrar aqui. Baixe o arquivo para abrir no aparelho.");
  if (a.tipo === "application/pdf") return p.replaceChildren(ehCelular
    // No celular o navegador não mostra PDF dentro da página: abre no leitor do aparelho
    ? el("div", { className: "abrePdf" }, el("span", { className: "doc", innerHTML: ICONE_DOC }), el("a", { className: "btn forte", href: d.signedUrl, target: "_blank", rel: "noopener", textContent: "Abrir PDF" }))
    : el("iframe", { src: d.signedUrl, title: a.nome }));
  p.replaceChildren(a.tipo === "video/mp4" ? el("video", { src: d.signedUrl, controls: true, autoplay: true, playsInline: true, onerror: falhou }) : el("img", { src: d.signedUrl, alt: a.nome, onerror: falhou }));
}
$("vFechar").onclick = () => $("visor").close();
$("visor").onclose = () => { $("visor").marca = null; $("palco").replaceChildren(); };
async function baixar(a) {
  if (ehIOS && comoApp()) return baixarNoIphone(a);
  const { data: d, error } = await sb.storage.from(BALDE).createSignedUrl(a.caminho, 300, { download: a.nome });
  if (error) return $("visor").open ? $("palco").replaceChildren(explicar(error)) : avisar(explicar(error));
  const l = el("a", { href: d.signedUrl, download: a.nome }); document.body.append(l); l.click(); l.remove();
}

// No iPhone, o aplicativo instalado salva pelo menu de compartilhar (Fotos ou Arquivos)
function baixarNoIphone(a) {
  let arq;
  const txt = el("p", { textContent: "Preparando… 0%" });
  if ($("visor").open) $("visor").close();
  janela("Baixar “" + a.nome + "”", txt, "Salvar no iPhone", async () => {
    try { await navigator.share({ files: [arq] }); } catch (e) { if (e.name !== "AbortError") throw e; }
  });
  const b = $("fJanela").querySelector(".forte"); b.disabled = true;
  const parar = new AbortController(); $("janela").addEventListener("close", () => parar.abort(), { once: true });
  (async () => {
    const { data: d, error } = await sb.storage.from(BALDE).createSignedUrl(a.caminho, 3600);
    if (error) throw error;
    const r = await fetch(d.signedUrl, { signal: parar.signal }); if (!r.ok) throw {};
    const partes = [], l = r.body.getReader(); let n = 0;
    for (let x; !(x = await l.read()).done;) { partes.push(x.value); n += x.value.length; txt.textContent = "Preparando… " + Math.min(99, Math.floor(n / a.tamanho * 100)) + "%"; }
    arq = new File(partes, a.nome, { type: a.tipo });
    txt.textContent = "Pronto. Toque em salvar e escolha Fotos ou Arquivos."; b.disabled = false;
  })().catch(e => { if (!parar.signal.aborted) txt.textContent = explicar(e); });
}

/* ---------- aplicativo ---------- */
const comoApp = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const ehIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const ehCelular = ehIOS || /Android/.test(navigator.userAgent);
let pedido = null, instalado = false;
const podeInstalar = () => !comoApp() && (pedido || ehCelular);
function convidar() {
  if (!$("convite")) return; // página antiga ainda guardada no navegador
  let nao = false; try { nao = localStorage.getItem("semConvite") === "1"; } catch {}
  $("convite").hidden = nao || !ehCelular || comoApp() || instalado;
}
addEventListener("beforeinstallprompt", e => { e.preventDefault(); pedido = e; convidar(); });
addEventListener("appinstalled", () => { pedido = null; instalado = true; convidar(); });
async function instalar() {
  if (pedido) { const p = pedido; pedido = null; p.prompt(); await p.userChoice; return; }
  const passos = ehIOS
    ? ["Toque no botão de compartilhar do navegador (o quadrado com a seta para cima).", "Role e toque em “Adicionar à Tela de Início”.", "Toque em “Adicionar”."]
    : ["Toque no menu de três pontos do navegador.", "Toque em “Instalar aplicativo” ou “Adicionar à tela inicial”.", "Confirme."];
  janela("Instalar no celular", el("ol", { className: "passos" }, ...passos.map(t => el("li", { textContent: t }))), "Entendi", async () => {});
}
if ($("instalar")) $("instalar").onclick = instalar;
if ($("dispensar")) $("dispensar").onclick = () => { $("convite").hidden = true; try { localStorage.setItem("semConvite", "1"); } catch {} };
convidar();
// Ao voltar para o aplicativo, mostra o que a família enviou nesse meio-tempo
let saiu = 0;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) saiu = Date.now();
  else if (saiu && Date.now() - saiu > 60000 && usuario && !$("app").hidden && !enviando && !document.querySelector("dialog[open]")) carregar();
});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

/* ---------- envio ---------- */
const fila = []; let enviando = 0;
$("enviar").onclick = () => $("arquivo").click();
if ($("zona")) $("zona").onclick = () => $("arquivo").click();
if ($("tecla") && /Mac/.test(navigator.platform)) $("tecla").textContent = "⌘V";
const nomeDaPasta = () => trilha.length ? "“" + trilha[trilha.length - 1].nome + "”" : "Todos os arquivos";
// Colar: arquivos copiados do computador ou uma imagem copiada da tela
addEventListener("paste", e => {
  const fs = [...(e.clipboardData?.files || [])];
  if (emNotas || !fs.length || !usuario || $("app").hidden || document.querySelector("dialog[open]")) return;
  e.preventDefault();
  if (termo) return avisar("Saia da busca e abra a pasta onde quer colar.");
  const d = new Date(), h = d.toLocaleDateString("pt-BR").replace(/\//g, "-") + " " + d.toLocaleTimeString("pt-BR").replace(/:/g, "h").replace(/h(\d+)$/, "m$1s");
  // Imagem copiada da tela chega sempre como "image.png": ganha data e hora no nome
  receber(fs.map((f, i) => /^image\.\w+$/.test(f.name) ? new File([f], "Colado " + h + (fs.length > 1 ? " " + (i + 1) : "") + f.name.slice(5), { type: f.type }) : f));
});
$("arquivo").onchange = e => { receber([...e.target.files]); e.target.value = ""; };
let camadas = 0; const temArquivo = e => [...(e.dataTransfer?.types || [])].includes("Files");
const podeSoltar = () => !$("app").hidden && !termo && !emNotas && !document.querySelector("dialog[open]");
addEventListener("dragenter", e => { if (temArquivo(e)) { camadas++; $("solte").textContent = "Solte para enviar em " + nomeDaPasta(); $("solte").hidden = !podeSoltar(); } });
addEventListener("dragleave", e => { if (temArquivo(e) && --camadas <= 0) { camadas = 0; $("solte").hidden = true; } });
addEventListener("dragover", e => { if (temArquivo(e)) e.preventDefault(); });
addEventListener("drop", e => { if (!temArquivo(e)) return; e.preventDefault(); camadas = 0; $("solte").hidden = true; if (podeSoltar()) receber([...e.dataTransfer.files]); });
addEventListener("beforeunload", e => { if (fila.some(i => i.st === "espera" || i.st === "enviando")) e.preventDefault(); });

function receber(arqs) {
  const destino = pastaAtual, limite = cfg.limiteMB || 50;
  for (const f of arqs) {
    const ext = f.name.split(".").pop().toLowerCase();
    const tipo = Object.keys(TIPOS).find(t => TIPOS[t].includes(ext) && (!f.type || f.type === t));
    const it = { f, tipo, destino, id: crypto.randomUUID(), st: "espera", pct: 0 };
    if (!tipo) { it.st = "recusado"; it.erro = "Formato não aceito. Use PNG, JPEG, MP4 ou PDF."; }
    else if (!f.size) { it.st = "recusado"; it.erro = "Este arquivo está vazio."; }
    else if (f.size > limite * 1048576) { it.st = "recusado"; it.erro = "Tem " + tamanho(f.size) + ". O máximo é " + limite + " MB."; }
    fila.push(it); criarLinha(it);
  }
  if (arqs.length) $("fila").hidden = false;
  resumo(); girar();
}
function criarLinha(it) {
  it.li = el("li"); it.txt = el("span", { className: "meta" }); it.bar = el("progress", { max: 100, value: 0 }); it.bar.setAttribute("aria-label", "Envio de " + it.f.name);
  it.msg = el("div", { className: "falha" });
  it.re = el("button", { className: "btn", textContent: "Tentar de novo", onclick: () => { it.st = "espera"; pintar(it); resumo(); girar(); } });
  it.li.append(el("div", { className: "l" }, el("span", { className: "nome", textContent: it.f.name, title: it.f.name }), it.txt, it.re), it.bar, it.msg);
  $("filaL").append(it.li); pintar(it);
}
function pintar(it) {
  it.txt.textContent = { espera: "Na fila", enviando: Math.floor(it.pct) + "%", pronto: "Enviado" }[it.st] || "";
  it.bar.value = it.pct; it.bar.hidden = it.st !== "enviando" && it.st !== "espera"; it.re.hidden = it.st !== "falhou";
  it.msg.textContent = it.st === "falhou" || it.st === "recusado" ? it.erro : ""; it.msg.hidden = !it.msg.textContent;
}
function resumo() {
  const n = s => fila.filter(i => i.st === s).length, falta = n("espera") + n("enviando"), ruim = n("falhou") + n("recusado");
  $("filaT").textContent = falta ? "Enviando " + falta + (falta > 1 ? " arquivos" : " arquivo") : ruim ? ruim + (ruim > 1 ? " não foram enviados" : " não foi enviado") : "Tudo enviado";
  $("filaX").hidden = falta > 0;
}
$("filaX").onclick = () => { fila.length = 0; $("filaL").replaceChildren(); $("fila").hidden = true; };
function girar() {
  while (enviando < 2) {
    const it = fila.find(i => i.st === "espera"); if (!it) break;
    enviando++; it.st = "enviando"; pintar(it); resumo();
    enviarUm(it).then(() => { it.st = "pronto"; }, e => { it.st = "falhou"; it.erro = explicarEnvio(e); }).then(() => {
      enviando--; pintar(it); resumo(); girar();
      if (it.st === "pronto" && !enviando && !fila.some(i => i.st === "espera")) carregar();
    });
  }
}
function explicarEnvio(e) {
  const s = e?.originalResponse?.getStatus?.(), corpo = e?.originalResponse?.getBody?.() || e?.message || "";
  if (s === 413 || /exceeded|too large|maximum/i.test(corpo)) return "Maior que o limite do Supabase ou sem espaço no plano.";
  if (s === 415 || /mime/i.test(corpo)) return "Formato não aceito. Use PNG, JPEG, MP4 ou PDF.";
  if (e?.code === "23503") return "A pasta de destino foi excluída.";
  if (!s && e?.originalRequest) return "A conexão caiu. Tente de novo.";
  return explicar({ code: e?.code, message: corpo });
}
async function enviarUm(it) {
  const caminho = "originais/" + it.id + "." + TIPOS[it.tipo][0];
  if (!it.subiu) { await subir(it, caminho); it.subiu = true; }
  if (it.mini === undefined && it.tipo === "application/pdf") it.mini = null;
  if (it.mini === undefined) {
    it.mini = null; const b = await miniatura(it).catch(() => null);
    if (b) { const c = "mini/" + it.id + ".jpg"; const { error } = await sb.storage.from(BALDE).upload(c, b, { contentType: "image/jpeg" }); if (!error) it.mini = c; }
  }
  const { error } = await sb.from("arquivos").insert({ id: it.id, nome: it.f.name.slice(-200), pasta_id: it.destino, caminho, miniatura: it.mini, tipo: it.tipo, tamanho: it.f.size });
  if (error && !(error.code === "23505")) throw error; // 23505: já tinha sido registrado
}
function subir(it, caminho) {
  return new Promise((ok, falha) => {
    if (it.up) return void ((it.up.options.onSuccess = () => ok()), (it.up.options.onError = falha), it.up.start()); // continua de onde parou
    it.up = new window.LIB.Upload(it.f, {
      endpoint: cfg.url.replace(/\/+$/, "") + "/storage/v1/upload/resumable",
      retryDelays: [0, 2000, 5000, 10000, 20000], chunkSize: 6 * 1024 * 1024, uploadDataDuringCreation: true,
      storeFingerprintForResuming: false, removeFingerprintOnSuccess: true,
      headers: { apikey: cfg.chave, "x-upsert": "false" },
      metadata: { bucketName: BALDE, objectName: caminho, contentType: it.tipo, cacheControl: "3600" },
      onBeforeRequest: async req => { const { data: { session } } = await sb.auth.getSession(); if (session) req.setHeader("Authorization", "Bearer " + session.access_token); },
      onProgress: (a, b) => { it.pct = a / b * 99; pintar(it); }, onSuccess: () => ok(), onError: falha
    });
    it.up.start();
  });
}
async function miniatura(it) {
  const url = URL.createObjectURL(it.f);
  try {
    const fonte = it.tipo === "video/mp4" ? await quadro(url) : await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    const w = fonte.videoWidth || fonte.naturalWidth, h = fonte.videoHeight || fonte.naturalHeight, k = Math.min(1, 520 / Math.min(w, h));
    const c = el("canvas", { width: Math.round(w * k), height: Math.round(h * k) }), x = c.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(fonte, 0, 0, c.width, c.height);
    return await new Promise(ok => c.toBlob(ok, "image/jpeg", .8));
  } finally { URL.revokeObjectURL(url); }
}
function quadro(url) {
  return new Promise((ok, no) => {
    const v = el("video", { muted: true, playsInline: true, preload: "auto" }); setTimeout(no, 10000);
    v.onerror = no; v.onloadeddata = () => { v.currentTime = Math.min(.5, (v.duration || 1) / 2); }; v.onseeked = () => ok(v); v.src = url; v.load();
  });
}

/* ---------- começo ---------- */
(async () => {
  if (!/^https?:\/\//.test(cfg.url || "") || !cfg.chave || /COLE_AQUI/.test(cfg.chave)) { mostrarEntrada("nada"); return msgEntrada("Falta configurar: preencha a URL e a chave pública do Supabase no arquivo config.js."); }
  if (/^sb_secret_/.test(cfg.chave)) { mostrarEntrada("nada"); return msgEntrada("O config.js está com a chave secreta. Troque pela chave pública e gere uma nova chave secreta no Supabase."); }
  sb = window.LIB.createClient(cfg.url, cfg.chave);
  sb.auth.onAuthStateChange(ev => { if (ev === "SIGNED_OUT" && usuario) location.replace(location.pathname); });
  await abrirApp();
})();
