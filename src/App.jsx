import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Excalidraw } from "@excalidraw/excalidraw";
import {
  BookOpen, Check, ChevronDown, ChevronUp,
  Download, Eye, EyeOff, Headphones, Layers3, ListMusic,
  MoreHorizontal, Pause, Play, Plus, Radio, RefreshCw, Save, Settings2,
  SkipBack, SkipForward, Star, Trash2, Upload, Volume2, X
} from "lucide-react";

const STORE = "desenhei-e-sa:v1";
const defaultLayer = { id: "layer-default", name: "Camada 1", visible: true };
const initialLayers = [defaultLayer];

function readStore() {
  try { return JSON.parse(localStorage.getItem(STORE) || "{}"); }
  catch { return {}; }
}
function persist(value) {
  try { localStorage.setItem(STORE, JSON.stringify(value)); return true; }
  catch (error) { console.error("Falha ao salvar localmente", error); return false; }
}
function uid() { return crypto.randomUUID?.() || Math.random().toString(36).slice(2); }
function fmt(seconds = 0) {
  if (!Number.isFinite(seconds)) return "00:00";
  const s = Math.floor(seconds);
  return `${Math.floor(s / 3600) ? String(Math.floor(s / 3600)).padStart(2,"0") + ":" : ""}${String(Math.floor((s % 3600) / 60)).padStart(2,"0")}:${String(s % 60).padStart(2,"0")}`;
}
function parseFeed(xmlText, feedUrl) {
  const doc = new DOMParser().parseFromString(xmlText, "text/xml");
  if (doc.querySelector("parsererror")) throw new Error("O endereço não retornou um XML/RSS válido.");
  const channel = doc.querySelector("channel") || doc;
  const text = (node, selector) => node.querySelector(selector)?.textContent?.trim() || "";
  const title = text(channel, "title") || new URL(feedUrl).hostname;
  const image = channel.querySelector("itunes\\:image, image url")?.getAttribute("href")
    || channel.querySelector("image url")?.textContent || "";
  const items = [...doc.querySelectorAll("item, entry")].slice(0, 50).map((item, index) => {
    const enclosure = item.querySelector("enclosure[url], link[rel='enclosure']");
    const audioUrl = enclosure?.getAttribute("url") || enclosure?.getAttribute("href") || "";
    const link = item.querySelector("link")?.getAttribute("href") || text(item, "link");
    const itemImage = item.querySelector("itunes\\:image")?.getAttribute("href") || image;
    return {
      id: text(item, "guid") || link || `${feedUrl}#${index}`,
      title: text(item, "title") || "Episódio sem título",
      description: (text(item, "description") || text(item, "summary") || "").slice(0, 1200),
      date: text(item, "pubDate") || text(item, "published"),
      audioUrl, link, image: itemImage
    };
  }).filter(item => item.audioUrl);
  return { title, image, episodes: items };
}
async function loadFeed(url) {
  const target = url.trim();
  if (!/^https?:\/\//i.test(target)) throw new Error("Informe um endereço RSS iniciado por http:// ou https://.");
  let response;
  try {
    response = await fetch(target, { cache: "no-store" });
    if (!response.ok) throw new Error("HTTP " + response.status);
  } catch {
    response = await fetch("https://api.allorigins.win/raw?url=" + encodeURIComponent(target));
    if (!response.ok) throw new Error("Não foi possível acessar o feed. Verifique o endereço ou CORS.");
  }
  return parseFeed(await response.text(), target);
}

export default function App() {
  const saved = useMemo(readStore, []);
  const [layers, setLayers] = useState(Array.isArray(saved.layers) && saved.layers.length ? saved.layers : initialLayers);
  const [elements, setElements] = useState(Array.isArray(saved.elements) ? saved.elements : []);
  const [appState, setAppState] = useState(saved.appState || {});
  const [activeLayer, setActiveLayer] = useState(
    Array.isArray(saved.layers) && saved.layers.some(layer => layer.id === saved.activeLayer)
      ? saved.activeLayer : (saved.layers?.[0]?.id || defaultLayer.id)
  );
  const [selectedLayers, setSelectedLayers] = useState(
    Array.isArray(saved.selectedLayers)
      ? saved.selectedLayers.filter(id => saved.layers?.some(layer => layer.id === id))
      : [saved.activeLayer || saved.layers?.[0]?.id || defaultLayer.id]
  );
  const [feeds, setFeeds] = useState(Array.isArray(saved.feeds) ? saved.feeds.slice(0, 5) : []);
  const [currentEpisode, setCurrentEpisode] = useState(saved.currentEpisode || null);
  const [progress, setProgress] = useState(saved.progress && typeof saved.progress === "object" ? saved.progress : {});
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [showPodcast, setShowPodcast] = useState(false);
  const [showFeedForm, setShowFeedForm] = useState(false);
  const [feedUrl, setFeedUrl] = useState("");
  const [feedLoading, setFeedLoading] = useState(false);
  const [refreshingFeed, setRefreshingFeed] = useState(null);
  const [feedError, setFeedError] = useState("");
  const [search, setSearch] = useState("");
  const [saveState, setSaveState] = useState("saved");
  const [storageWarning, setStorageWarning] = useState("");
  const [renameId, setRenameId] = useState(null);
  const [renameValue, setRenameValue] = useState("");
  const [volume, setVolume] = useState(0.85);
  const [playbackRate, setPlaybackRate] = useState(saved.playbackRate || 1);
  const [favorites, setFavorites] = useState(Array.isArray(saved.favorites) ? saved.favorites : []);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const excalidrawRef = useRef(null);
  const audioRef = useRef(null);
  const saveTimer = useRef(null);
  const activeLayerRef = useRef(activeLayer);
  activeLayerRef.current = activeLayer;
  const visibleElementsRef = useRef([]);
  const lastProgressPersistRef = useRef({ id: null, time: 0 });


  const visibleElements = useMemo(() => {
    const order = new Map(layers.map((layer, index) => [layer.id, index]));
    return elements
      .filter(el => layers.find(layer => layer.id === (el.customData?.layerId || defaultLayer.id))?.visible !== false)
      .sort((a, b) => (order.get(a.customData?.layerId || defaultLayer.id) ?? 0) - (order.get(b.customData?.layerId || defaultLayer.id) ?? 0));
  }, [elements, layers]);
  const activeLayerName = layers.find(layer => layer.id === activeLayer)?.name || "Camada";
  visibleElementsRef.current = visibleElements;
  const visibilitySignature = layers.map(layer => `${layer.id}:${layer.visible}`).join("|");
  const previousVisibility = useRef(visibilitySignature);

  useEffect(() => {
    if (previousVisibility.current !== visibilitySignature) {
      previousVisibility.current = visibilitySignature;
      excalidrawRef.current?.updateScene({ elements: visibleElementsRef.current });
    }
  }, [visibilitySignature]);

  const saveNow = useCallback((patch = {}) => {
    setSaveState("saving");
    const data = {
      layers, elements, appState: { viewBackgroundColor: appState.viewBackgroundColor, zoom: appState.zoom },
      activeLayer, selectedLayers, feeds, currentEpisode, progress, playbackRate, favorites, ...patch
    };
    const ok = persist(data);
    setSaveState(ok ? "saved" : "error");
    setStorageWarning(ok ? "" : "O armazenamento local está cheio ou indisponível. Exporte seu desenho para não perder alterações.");
  }, [layers, elements, appState, activeLayer, feeds, currentEpisode, progress, playbackRate, favorites]);

  useEffect(() => {
    clearTimeout(saveTimer.current);
    setSaveState("saving");
    saveTimer.current = setTimeout(() => saveNow(), 650);
    return () => clearTimeout(saveTimer.current);
  }, [layers, elements, appState, activeLayer, feeds, currentEpisode, progress, saveNow]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentEpisode?.audioUrl) return;
    audio.src = currentEpisode.audioUrl;
    audio.volume = volume;
    audio.load();
    const savedTime = progress[currentEpisode.id] || 0;
    const restore = () => { if (savedTime > 0 && savedTime < audio.duration) audio.currentTime = savedTime; };
    audio.addEventListener("loadedmetadata", restore, { once: true });
    if (playing) audio.play().catch(() => setPlaying(false));
    return () => audio.removeEventListener("loadedmetadata", restore);
  }, [currentEpisode?.id]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;
    audio.playbackRate = playbackRate;
    if (playing) audio.play().catch(() => setPlaying(false));
    else audio.pause();
  }, [playing, volume, playbackRate]);

  useEffect(() => {
    const onKey = event => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault(); saveNow();
      }
      if (event.key === "Escape") { setShowPodcast(false); setShowFeedForm(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saveNow]);

  const onChange = useCallback((changed, state) => {
    const previous = new Map(elements.map(el => [el.id, el]));
    const merged = changed.map(el => {
      const old = previous.get(el.id);
      const layerId = el.customData?.layerId || old?.customData?.layerId || activeLayerRef.current;
      return { ...el, customData: { ...(el.customData || {}), layerId } };
    });
    // Excalidraw only knows about visible layers. Preserve every element in
    // hidden layers when the visible scene changes, otherwise toggling a layer
    // could accidentally erase its contents from the persisted document.
    const hidden = elements.filter(el =>
      layers.find(layer => layer.id === (el.customData?.layerId || defaultLayer.id))?.visible === false
    );
    const next = [...hidden, ...merged];
    setElements(next);
    setAppState({ viewBackgroundColor: state.viewBackgroundColor, zoom: state.zoom });
  }, [elements, layers]);

  const changeLayerVisibility = id => {
    setLayers(old => old.map(layer => layer.id === id ? { ...layer, visible: !layer.visible } : layer));
  };
  const addLayer = () => {
    const layer = { id: uid(), name: `Camada ${layers.length + 1}`, visible: true };
    setLayers(old => [...old, layer]); setActiveLayer(layer.id); setSelectedLayers([layer.id]);
  };
  const renameLayer = layer => {
    const name = renameValue.trim();
    if (name) setLayers(old => old.map(item => item.id === layer.id ? { ...item, name } : item));
    setRenameId(null);
  };
  const deleteLayer = id => {
    if (layers.length === 1) return;
    const fallback = layers.find(layer => layer.id !== id);
    setElements(old => old.map(el => el.customData?.layerId === id
      ? { ...el, customData: { ...(el.customData || {}), layerId: fallback.id } } : el));
    setLayers(old => old.filter(layer => layer.id !== id));
    setSelectedLayers(old => old.filter(layerId => layerId !== id).length ? old.filter(layerId => layerId !== id) : [fallback.id]);
    if (activeLayer === id) setActiveLayer(fallback.id);
  };
  const moveLayer = (id, direction) => {
    const index = layers.findIndex(layer => layer.id === id);
    const target = index + direction;
    if (target < 0 || target >= layers.length) return;
    const next = [...layers]; [next[index], next[target]] = [next[target], next[index]];
    setLayers(next);
  };
  const moveSelectedToActive = () => {
    const api = excalidrawRef.current;
    const selected = api?.getAppState?.().selectedElementIds || {};
    if (!Object.values(selected).some(Boolean)) return;
    setElements(old => old.map(el => selected[el.id]
      ? { ...el, customData: { ...(el.customData || {}), layerId: activeLayer } } : el));
  };
  const mergeLayers = () => {
    const selectedIds = layers.filter(layer => selectedLayers.includes(layer.id)).map(layer => layer.id);
    if (selectedIds.length < 2) return;
    const target = selectedIds.includes(activeLayer) ? activeLayer : selectedIds[0];
    setElements(old => old.map(el => selectedIds.includes(el.customData?.layerId || defaultLayer.id)
      ? { ...el, customData: { ...(el.customData || {}), layerId: target } } : el));
    setLayers(old => old.filter(layer => !selectedIds.includes(layer.id) || layer.id === target));
    setActiveLayer(target);
    setSelectedLayers([target]);
  };

  const addFeed = async event => {
    event.preventDefault();
    setFeedError("");
    if (feeds.length >= 5) { setFeedError("Limite de 5 origens atingido."); return; }
    setFeedLoading(true);
    try {
      const normalizedUrl = new URL(feedUrl.trim()).href;
      if (feeds.some(feed => feed.url === normalizedUrl)) throw new Error("Este feed já foi adicionado.");
      const parsed = await loadFeed(normalizedUrl);
      if (!parsed.episodes.length) throw new Error("O feed foi acessado, mas não contém episódios com áudio.");
      setFeeds(old => [...old, { id: uid(), url: normalizedUrl, ...parsed }]);
      setFeedUrl(""); setShowFeedForm(false);
    } catch (error) { setFeedError(error.message || "Falha ao carregar o feed."); }
    finally { setFeedLoading(false); }
  };
  const refreshFeed = async feed => {
    setFeedError("");
    setRefreshingFeed(feed.id);
    try {
      const parsed = await loadFeed(feed.url);
      if (!parsed.episodes.length) throw new Error("O feed não retornou episódios com áudio; sua biblioteca anterior foi preservada.");
      setFeeds(old => old.map(item => {
        if (item.id !== feed.id) return item;
        // RSS feeds commonly expose only their latest 20–50 episodes.
        // Merge instead of replacing so older episodes already saved remain available.
        const freshIds = new Set(parsed.episodes.map(episode => episode.id));
        const retainedEpisodes = item.episodes.filter(episode => !freshIds.has(episode.id));
        return {
          ...item,
          ...parsed,
          // Keep the RSS order (usually newest first), then append older cached episodes.
          episodes: [...parsed.episodes, ...retainedEpisodes].slice(0, 100)
        };
      }));
    } catch (error) {
      setFeedError(`Falha ao atualizar ${feed.title}: ${error.message || "erro de rede"}`);
    } finally {
      setRefreshingFeed(null);
    }
  };
  const removeFeed = id => {
    const feed = feeds.find(item => item.id === id);
    setFeeds(old => old.filter(item => item.id !== id));
    if (currentEpisode && feed?.episodes.some(ep => ep.id === currentEpisode.id)) {
      setPlaying(false); setCurrentEpisode(null);
    }
  };
  const toggleFavorite = id => setFavorites(old => old.includes(id) ? old.filter(item => item !== id) : [...old, id]);
  const playEpisode = episode => {
    if (currentEpisode) commitProgress();
    setCurrentEpisode(episode); setCurrentTime(progress[episode.id] || 0); setPlaying(true);
  };
  const episodeList = feeds.flatMap(feed => feed.episodes.map(ep => ({ ...ep, feedTitle: feed.title })));
  const playAdjacent = direction => {
    const index = episodeList.findIndex(ep => ep.id === currentEpisode?.id);
    const next = episodeList[index + direction];
    if (next) { playEpisode(next); return true; }
    return false;
  };
  const commitProgress = () => {
    const audio = audioRef.current;
    if (!audio || !currentEpisode || !Number.isFinite(audio.currentTime)) return;
    const time = audio.currentTime || 0;
    setProgress(old => ({ ...old, [currentEpisode.id]: time }));
    lastProgressPersistRef.current = { id: currentEpisode.id, time };
  };
  const updateProgress = () => {
    const audio = audioRef.current;
    if (!audio) return;
    const time = audio.currentTime || 0;
    setCurrentTime(time);
    setDuration(audio.duration || 0);
    if (currentEpisode && Number.isFinite(time)) {
      const last = lastProgressPersistRef.current;
      // Avoid serializing the entire drawing on every audio timeupdate.
      // Persist playback position at most every 10 seconds; pause/end commits exactly.
      if (last.id !== currentEpisode.id || time - last.time >= 10) {
        setProgress(old => ({ ...old, [currentEpisode.id]: time }));
        lastProgressPersistRef.current = { id: currentEpisode.id, time };
      }
    }
  };
  const exportDrawing = () => {
    const blob = new Blob([JSON.stringify({ type: "excalidraw", version: 2, source: "desenhei-e-sa", elements, appState, layers, activeLayer, selectedLayers }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a");
    a.href = url; a.download = "desenho.excalidraw"; a.click(); URL.revokeObjectURL(url);
  };
  const importDrawing = async event => {
    const file = event.target.files?.[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.elements)) throw new Error("Arquivo incompatível");
      const importedLayers = Array.isArray(data.layers) && data.layers.length ? data.layers : layers;
      const fallbackLayerId = importedLayers[0]?.id || defaultLayer.id;
      const importedElements = data.elements.map(el => {
        const storedLayerId = el.customData?.layerId;
        const layerId = importedLayers.some(layer => layer.id === storedLayerId) ? storedLayerId : fallbackLayerId;
        return { ...el, customData: { ...(el.customData || {}), layerId } };
      });
      setLayers(importedLayers);
      setElements(importedElements);
      setAppState(data.appState || {});
      const nextActiveLayer = importedLayers.some(layer => layer.id === data.activeLayer) ? data.activeLayer : fallbackLayerId;
      setActiveLayer(nextActiveLayer);
      setSelectedLayers([nextActiveLayer]);
      setTimeout(() => excalidrawRef.current?.updateScene({
        elements: importedElements.filter(el =>
          importedLayers.find(layer => layer.id === (el.customData?.layerId || fallbackLayerId))?.visible !== false
        ),
        appState: data.appState || {}
      }), 0);
    } catch { alert("Não foi possível importar este arquivo."); }
    event.target.value = "";
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand"><div className="brand-mark"><Layers3 size={19}/></div><div><strong>desenhei e sa</strong><span>QUADRO INFINITO</span></div></div>
        <div className="top-actions">
          <span className={`save-indicator ${saveState}`}><span className="save-dot"/>{saveState === "saving" ? "Salvando…" : saveState === "error" ? "Erro ao salvar" : "Salvo neste dispositivo"}</span>
          <button className="icon-btn" title="Salvar agora" onClick={() => saveNow()}><Save size={17}/></button>
          <button className="icon-btn" title="Exportar desenho" onClick={exportDrawing}><Download size={17}/></button>
          <label className="icon-btn" title="Importar desenho"><Upload size={17}/><input type="file" accept=".excalidraw,.json,application/json" onChange={importDrawing} hidden/></label>
          <button className="podcast-open" onClick={() => setShowPodcast(true)}><Headphones size={16}/> Podcasts <span>{feeds.length}/5</span></button>
        </div>
      </header>
      {storageWarning && <div className="storage-warning" role="alert">{storageWarning}</div>}
      <main className="workspace">
        <aside className="layers-panel">
          <div className="panel-heading"><div><Layers3 size={16}/><strong>Camadas</strong></div><button className="small-icon" onClick={addLayer} title="Nova camada"><Plus size={17}/></button></div>
          <p className="panel-hint">Selecione uma camada. Use Ctrl/⌘ + clique para selecionar várias e mesclar. A ordem controla a sobreposição.</p>
          <div className="layer-list">
            {layers.map((layer, index) => (
              <div key={layer.id} className={`layer-row ${activeLayer === layer.id ? "active" : ""} ${selectedLayers.includes(layer.id) ? "multi-selected" : ""}`}>
                <button className="layer-main" onClick={event => {
                  setActiveLayer(layer.id);
                  if (event.metaKey || event.ctrlKey) {
                    setSelectedLayers(old => old.includes(layer.id) ? old.filter(id => id !== layer.id) : [...old, layer.id]);
                  } else {
                    setSelectedLayers([layer.id]);
                  }
                  if (!layer.visible) changeLayerVisibility(layer.id);
                }}>
                  <span className="layer-index">{String(index + 1).padStart(2,"0")}</span>
                  {renameId === layer.id ? <input autoFocus value={renameValue} onChange={e => setRenameValue(e.target.value)} onBlur={() => renameLayer(layer)} onKeyDown={e => e.key === "Enter" && renameLayer(layer)} onClick={e => e.stopPropagation()}/> : <span className="layer-name">{layer.name}</span>}
                  <span className="layer-count">{elements.filter(el => (el.customData?.layerId || defaultLayer.id) === layer.id && !el.isDeleted).length}</span>
                </button>
                <button className="small-icon" title={layer.visible ? "Ocultar camada" : "Mostrar camada"} onClick={() => changeLayerVisibility(layer.id)}>{layer.visible ? <Eye size={14}/> : <EyeOff size={14}/>}</button>
                <div className="layer-menu">
                  <button className="small-icon" title="Renomear" onClick={() => { setRenameId(layer.id); setRenameValue(layer.name); }}><MoreHorizontal size={15}/></button>
                  <div className="layer-pop">
                    <button onClick={() => moveLayer(layer.id, -1)}><ChevronUp size={14}/> Subir</button>
                    <button onClick={() => moveLayer(layer.id, 1)}><ChevronDown size={14}/> Descer</button>
                    <button onClick={() => { setRenameId(layer.id); setRenameValue(layer.name); }}><Settings2 size={14}/> Renomear</button>
                    <button className="danger" onClick={() => deleteLayer(layer.id)} disabled={layers.length === 1}><Trash2 size={14}/> Excluir</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="layer-tools">
            <button onClick={moveSelectedToActive}>Mover seleção para ativa</button>
            <button onClick={mergeLayers} disabled={selectedLayers.length < 2}>Mesclar selecionadas ({selectedLayers.length})</button>
          </div>
          <div className="sidebar-bottom"><div className="active-label">CAMADA ATIVA</div><strong>{activeLayerName}</strong><span>Novos elementos serão associados a ela.</span></div>
        </aside>
        <section className="canvas-area">
          <div className="canvas-topline"><span>ÁREA DE TRABALHO</span><span>∞ CANVAS INFINITO</span></div>
          <div className="canvas">
            <Excalidraw
              excalidrawAPI={api => { excalidrawRef.current = api; }}
              initialData={{ elements: visibleElements, appState: { ...appState, currentItemStrokeColor: "#202020" } }}
              onChange={onChange}
              UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false } }}
            />
          </div>
          <div className="canvas-footer"><span><span className="status-dot"/> EDIÇÃO LOCAL</span><span>Ctrl/⌘ + S para salvar</span></div>
        </section>
      </main>

      <div className={`mini-player ${currentEpisode ? "has-episode" : ""}`}>
        <div className="mini-cover">{currentEpisode?.image ? <img src={currentEpisode.image} alt=""/> : <Headphones size={19}/>}</div>
        <div className="mini-meta"><strong>{currentEpisode?.title || "Seu próximo episódio"}</strong><span>{currentEpisode?.feedTitle || "Adicione até 5 feeds RSS para começar"}</span></div>
        <div className="player-controls">
          <button className="small-icon" onClick={() => playAdjacent(-1)} disabled={!currentEpisode}><SkipBack size={17}/></button>
          <button className="play-button" onClick={() => { if (!currentEpisode) setShowPodcast(true); else { if (playing) commitProgress(); setPlaying(!playing); } }}>{playing ? <Pause size={16} fill="currentColor"/> : <Play size={16} fill="currentColor"/>}</button>
          <button className="small-icon" onClick={() => playAdjacent(1)} disabled={!currentEpisode}><SkipForward size={17}/></button>
        </div>
        <span className="time-label">{fmt(currentTime)}</span>
        <input className="seek" type="range" min="0" max={duration || 1} value={Math.min(currentTime, duration || 1)} onChange={e => { if (audioRef.current) audioRef.current.currentTime = Number(e.target.value); }}/>
        <span className="time-label">{fmt(duration)}</span>
        <label className="rate-control" title="Velocidade"><select aria-label="Velocidade de reprodução" value={playbackRate} onChange={e => setPlaybackRate(Number(e.target.value))}><option value="0.75">0,75×</option><option value="1">1×</option><option value="1.25">1,25×</option><option value="1.5">1,5×</option><option value="1.75">1,75×</option><option value="2">2×</option></select></label><label className="volume-control" title="Volume"><Volume2 size={15}/><input aria-label="Volume" type="range" min="0" max="1" step="0.05" value={volume} onChange={e => setVolume(Number(e.target.value))}/></label>
        <button className="small-icon podcast-library" onClick={() => setShowPodcast(true)} title="Abrir biblioteca"><ListMusic size={18}/></button>
        <audio ref={audioRef} onTimeUpdate={updateProgress} onLoadedMetadata={updateProgress} onEnded={() => { commitProgress(); if (!playAdjacent(1)) setPlaying(false); }} onError={() => { setPlaying(false); setFeedError("Não foi possível reproduzir este áudio. O servidor pode bloquear o acesso ou o endereço pode estar indisponível."); }}/>
      </div>

      {showPodcast && <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && setShowPodcast(false)}>
        <section className="podcast-modal">
          <header className="modal-header"><div><div className="eyebrow">ÁUDIO • BIBLIOTECA PESSOAL</div><h2><Radio size={22}/> Podcasts</h2><p>Seus programas em um só lugar. Até cinco origens RSS.</p></div><button className="icon-btn" onClick={() => setShowPodcast(false)}><X size={19}/></button></header>
          <div className="feed-toolbar"><span>{feeds.length} de 5 origens cadastradas</span><button className="primary-btn" onClick={() => setShowFeedForm(!showFeedForm)} disabled={feeds.length >= 5}><Plus size={15}/> Adicionar feed</button></div>
          {feedError && !showFeedForm && <p className="error-text global-feed-error">{feedError}</p>}
          {showFeedForm && <form className="feed-form" onSubmit={addFeed}><label>URL do feed RSS/XML</label><div><input value={feedUrl} onChange={e => setFeedUrl(e.target.value)} placeholder="https://exemplo.com/podcast/feed.xml" type="url" required/><button className="primary-btn" disabled={feedLoading}>{feedLoading ? <RefreshCw className="spin" size={15}/> : <Plus size={15}/>} Adicionar</button></div>{feedError && <p className="error-text">{feedError}</p>}<small>Feeds públicos. Alguns servidores bloqueiam leitura pelo navegador (CORS); nesses casos é necessário um proxy compatível.</small></form>}
          <div className="podcast-content">
            <div className="feed-column"><div className="section-label">SUAS ORIGENS</div>{feeds.length === 0 ? <div className="empty-state"><BookOpen size={23}/><strong>Nenhum feed adicionado</strong><span>Adicione um endereço RSS para carregar os episódios.</span></div> : feeds.map(feed => <div className="feed-card" key={feed.id}><div className="feed-avatar">{feed.image ? <img src={feed.image} alt=""/> : <Radio size={18}/>}</div><div className="feed-details"><strong>{feed.title}</strong><span>{feed.episodes.length} episódios disponíveis</span></div><button className="small-icon" onClick={() => refreshFeed(feed)} title="Atualizar episódios" disabled={refreshingFeed === feed.id}>{refreshingFeed === feed.id ? <RefreshCw className="spin" size={14}/> : <RefreshCw size={14}/>}</button><button className="small-icon danger-icon" onClick={() => removeFeed(feed.id)} title="Remover feed"><Trash2 size={15}/></button></div>)}</div>
            <div className="episode-column"><div className="section-label episode-heading">EPISÓDIOS {search && "• FILTRADOS"}<button className={`favorite-filter ${favoritesOnly ? "active" : ""}`} onClick={() => setFavoritesOnly(!favoritesOnly)}><Star size={12} fill={favoritesOnly ? "currentColor" : "none"}/> Favoritos</button></div><input className="search-input" value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar episódio ou programa…"/>{episodeList.filter(ep => (!favoritesOnly || favorites.includes(ep.id)) && `${ep.title} ${ep.feedTitle}`.toLowerCase().includes(search.toLowerCase())).length === 0 ? <div className="empty-state compact"><Headphones size={22}/><span>Os episódios dos seus feeds aparecerão aqui.</span></div> : episodeList.filter(ep => (!favoritesOnly || favorites.includes(ep.id)) && `${ep.title} ${ep.feedTitle}`.toLowerCase().includes(search.toLowerCase())).map(ep => <button className={`episode-row ${currentEpisode?.id === ep.id ? "selected" : ""}`} key={ep.id} onClick={() => playEpisode(ep)}><span className="episode-play">{currentEpisode?.id === ep.id && playing ? <Volume2 size={15}/> : <Play size={14}/>}</span><span className="episode-info"><strong>{ep.title}</strong><small>{ep.feedTitle} {ep.date ? " • " + new Date(ep.date).toLocaleDateString("pt-BR") : ""}</small></span><span className={`favorite-toggle ${favorites.includes(ep.id) ? "active" : ""}`} role="button" title={favorites.includes(ep.id) ? "Remover dos favoritos" : "Adicionar aos favoritos"} onClick={event => { event.stopPropagation(); toggleFavorite(ep.id); }}><Star size={15} fill={favorites.includes(ep.id) ? "currentColor" : "none"}/></span></button>)}</div>
          </div>
          <footer className="modal-footer"><span><Check size={14}/> Feeds e progresso salvos neste dispositivo</span><span>Áudio via RSS / enclosure</span></footer>
        </section>
      </div>}
    </div>
  );
}