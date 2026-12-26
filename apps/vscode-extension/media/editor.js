(() => {
  const vscode = acquireVsCodeApi();
  const canvasShell = document.getElementById("canvas-shell");
  const canvas = document.getElementById("canvas");
  const edgeLayer = document.getElementById("edge-layer");
  const inspector = document.getElementById("inspector");
  const search = document.getElementById("search");
  const undoButton = document.getElementById("undo");
  const redoButton = document.getElementById("redo");
  const zoomLabel = document.getElementById("zoom-level");
  const nodeElements = new Map();

  const MIN_SCALE = 0.05;
  const MAX_SCALE = 4;
  let documentModel = null;
  let selectedId = null;
  let selectedRelationshipId = null;
  let scale = 1;
  let panX = 40;
  let panY = 40;
  let undoStack = [];
  let redoStack = [];
  let edgeOrigin = { x: 0, y: 0 };
  let pendingLocalDocument = null;
  let hasInitialDocument = false;

  function applyTransform() {
    canvas.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
    edgeLayer.style.transform = `translate(${panX + edgeOrigin.x * scale}px, ${panY + edgeOrigin.y * scale}px) scale(${scale})`;
    edgeLayer.style.transformOrigin = "0 0";
    const gridSpacing = Math.max(8, 24 * scale);
    canvasShell.style.backgroundSize = `${gridSpacing}px ${gridSpacing}px`;
    canvasShell.style.backgroundPosition = `${panX % gridSpacing}px ${panY % gridSpacing}px`;
    zoomLabel.textContent = `${Math.round(scale * 100)}%`;
  }

  function cloneDocument() {
    return JSON.parse(JSON.stringify(documentModel));
  }

  function recordHistory() {
    undoStack.push(cloneDocument());
    if (undoStack.length > 100) undoStack.shift();
    redoStack = [];
    updateHistoryButtons();
  }

  function updateHistoryButtons() {
    undoButton.disabled = undoStack.length === 0;
    redoButton.disabled = redoStack.length === 0;
  }

  function sendEdit() {
    const nextDocument = cloneDocument();
    pendingLocalDocument = JSON.stringify(nextDocument);
    vscode.postMessage({ type: "edit", document: nextDocument });
  }

  function nodeSize(node) {
    const element = nodeElements.get(node.id);
    return {
      width: element?.offsetWidth || node.size?.width || 180,
      height: element?.offsetHeight || node.size?.height || 72
    };
  }

  function graphBounds() {
    const nodes = documentModel?.nodes || [];
    if (!nodes.length) return null;
    const bounds = nodes.reduce((current, node) => {
      const size = nodeSize(node);
      return {
        minX: Math.min(current.minX, node.position.x),
        minY: Math.min(current.minY, node.position.y),
        maxX: Math.max(current.maxX, node.position.x + size.width),
        maxY: Math.max(current.maxY, node.position.y + size.height)
      };
    }, {
      minX: Infinity,
      minY: Infinity,
      maxX: -Infinity,
      maxY: -Infinity
    });
    return bounds;
  }

  function fitGraph() {
    const bounds = graphBounds();
    if (!bounds) return;
    const rect = canvasShell.getBoundingClientRect();
    const graphWidth = Math.max(1, bounds.maxX - bounds.minX);
    const graphHeight = Math.max(1, bounds.maxY - bounds.minY);
    const availableWidth = Math.max(1, rect.width - 96);
    const availableHeight = Math.max(1, rect.height - 96);
    scale = Math.min(
      MAX_SCALE,
      Math.max(MIN_SCALE, Math.min(availableWidth / graphWidth, availableHeight / graphHeight))
    );
    panX = (rect.width - graphWidth * scale) / 2 - bounds.minX * scale;
    panY = (rect.height - graphHeight * scale) / 2 - bounds.minY * scale;
    applyTransform();
  }

  function zoomAt(nextScale, x, y) {
    const rect = canvasShell.getBoundingClientRect();
    const centerX = x ?? rect.width / 2;
    const centerY = y ?? rect.height / 2;
    const previous = scale;
    scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, nextScale));
    panX = centerX - ((centerX - panX) * scale / previous);
    panY = centerY - ((centerY - panY) * scale / previous);
    applyTransform();
  }

  function portAnchor(node, port) {
    const size = nodeSize(node);
    if (port === "left") return { x: node.position.x, y: node.position.y + size.height / 2 };
    if (port === "top") return { x: node.position.x + size.width / 2, y: node.position.y };
    if (port === "bottom") {
      return { x: node.position.x + size.width / 2, y: node.position.y + size.height };
    }
    return { x: node.position.x + size.width, y: node.position.y + size.height / 2 };
  }

  function connectorPath(start, end, sourcePort, targetPort) {
    const direction = {
      left: { x: -1, y: 0 },
      right: { x: 1, y: 0 },
      top: { x: 0, y: -1 },
      bottom: { x: 0, y: 1 }
    };
    const distance = Math.max(40, Math.hypot(end.x - start.x, end.y - start.y) * 0.4);
    const sourceDirection = direction[sourcePort];
    const targetDirection = direction[targetPort];
    const control1 = {
      x: start.x + sourceDirection.x * distance,
      y: start.y + sourceDirection.y * distance
    };
    const control2 = {
      x: end.x + targetDirection.x * distance,
      y: end.y + targetDirection.y * distance
    };
    return `M ${start.x} ${start.y} C ${control1.x} ${control1.y}, ${control2.x} ${control2.y}, ${end.x} ${end.y}`;
  }

  function bezierPath(relationship, source, target) {
    const sourceSize = nodeSize(source);
    const targetSize = nodeSize(target);
    const deltaX = target.position.x + targetSize.width / 2 -
      (source.position.x + sourceSize.width / 2);
    const deltaY = target.position.y + targetSize.height / 2 -
      (source.position.y + sourceSize.height / 2);
    let sourcePort = relationship.sourcePort;
    let targetPort = relationship.targetPort;
    if (!["top", "right", "bottom", "left"].includes(sourcePort)) sourcePort = undefined;
    if (!["top", "right", "bottom", "left"].includes(targetPort)) targetPort = undefined;
    if (Math.abs(deltaX) >= Math.abs(deltaY)) {
      const direction = deltaX >= 0 ? 1 : -1;
      sourcePort ||= direction > 0 ? "right" : "left";
      targetPort ||= direction > 0 ? "left" : "right";
    } else {
      const direction = deltaY >= 0 ? 1 : -1;
      sourcePort ||= direction > 0 ? "bottom" : "top";
      targetPort ||= direction > 0 ? "top" : "bottom";
    }
    return connectorPath(
      portAnchor(source, sourcePort),
      portAnchor(target, targetPort),
      sourcePort,
      targetPort
    );
  }

  function render() {
    if (!documentModel) return;
    canvas.replaceChildren();
    edgeLayer.replaceChildren();
    nodeElements.clear();

    documentModel.nodes.forEach(node => {
      const element = document.createElement("article");
      element.className = `node ${node.kind || "component"}${selectedId === node.id ? " selected" : ""}`;
      element.dataset.nodeId = node.id;
      element.style.left = `${node.position.x}px`;
      element.style.top = `${node.position.y}px`;
      element.innerHTML = `
        <div class="node-kind">${escapeHtml(node.kind)} · ${escapeHtml(node.verified || "unknown")}</div>
        <div class="node-title">${escapeHtml(node.title)}</div>
        ${node.summary ? `<div class="node-summary">${escapeHtml(node.summary)}</div>` : ""}
      `;
      element.addEventListener("pointerdown", event => beginDrag(event, node, element));
      element.addEventListener("click", event => {
        event.stopPropagation();
        selectNode(node.id);
      });
      canvas.appendChild(element);
      nodeElements.set(node.id, element);
    });
    renderEdgesOnly();
    applySearch();
    renderMinimap();
    applyTransform();
  }

  function escapeHtml(value) {
    const span = document.createElement("span");
    span.textContent = String(value ?? "");
    return span.innerHTML;
  }

  function beginDrag(event, node, element) {
    if (event.button !== 0) return;
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    const original = { x: node.position.x, y: node.position.y };
    const beforeMove = cloneDocument();
    let moved = false;
    element.setPointerCapture(event.pointerId);

    const onMove = moveEvent => {
      const dx = (moveEvent.clientX - startX) / scale;
      const dy = (moveEvent.clientY - startY) / scale;
      node.position.x = original.x + dx;
      node.position.y = original.y + dy;
      element.style.left = `${node.position.x}px`;
      element.style.top = `${node.position.y}px`;
      moved = true;
      renderEdgesOnly();
      renderMinimap();
    };
    const onUp = () => {
      element.removeEventListener("pointermove", onMove);
      element.removeEventListener("pointerup", onUp);
      if (moved) {
        undoStack.push(beforeMove);
        if (undoStack.length > 100) undoStack.shift();
        redoStack = [];
        updateHistoryButtons();
        sendEdit();
      }
    };
    element.addEventListener("pointermove", onMove);
    element.addEventListener("pointerup", onUp);
  }

  function selectRelationship(id) {
    const relationship = documentModel.relationships.find(edge => edge.id === id);
    if (!relationship) return;
    selectedRelationshipId = id;
    selectedId = null;
    document.querySelectorAll(".node").forEach(element => element.classList.remove("selected"));
    const source = documentModel.nodes.find(node => node.id === relationship.source);
    const target = documentModel.nodes.find(node => node.id === relationship.target);
    inspector.innerHTML = `
      <div class="inspector">
        <h2>Connection</h2>
        <dl>
          <dt>From</dt><dd>${escapeHtml(source?.title || relationship.source)}</dd>
          <dt>To</dt><dd>${escapeHtml(target?.title || relationship.target)}</dd>
          <dt>Type</dt><dd>${escapeHtml(relationship.kind)}</dd>
        </dl>
      </div>
    `;
    renderEdgesOnly();
  }

  function renderEdgesOnly() {
    edgeLayer.replaceChildren();
    const bounds = graphBounds();
    const padding = 128;
    const minX = bounds ? bounds.minX - padding : 0;
    const minY = bounds ? bounds.minY - padding : 0;
    const width = bounds ? bounds.maxX - bounds.minX + padding * 2 : 1;
    const height = bounds ? bounds.maxY - bounds.minY + padding * 2 : 1;
    edgeOrigin = { x: minX, y: minY };
    edgeLayer.style.width = `${width}px`;
    edgeLayer.style.height = `${height}px`;
    edgeLayer.setAttribute("viewBox", `${minX} ${minY} ${width} ${height}`);

    (documentModel.relationships || []).forEach(relationship => {
      if (selectedId && relationship.source !== selectedId && relationship.target !== selectedId) return;
      const source = documentModel.nodes.find(node => node.id === relationship.source);
      const target = documentModel.nodes.find(node => node.id === relationship.target);
      if (!source || !target) return;
      const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
      const edgePath = bezierPath(relationship, source, target);
      const isHighlighted = selectedRelationshipId === relationship.id ||
        selectedId === relationship.source || selectedId === relationship.target;
      const hitPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
      hitPath.setAttribute("d", edgePath);
      hitPath.setAttribute("fill", "none");
      hitPath.setAttribute("stroke", "transparent");
      hitPath.setAttribute("stroke-width", "14");
      hitPath.setAttribute("pointer-events", "stroke");
      const visiblePath = document.createElementNS("http://www.w3.org/2000/svg", "path");
      visiblePath.setAttribute("d", edgePath);
      visiblePath.setAttribute("fill", "none");
      visiblePath.setAttribute("stroke", isHighlighted ? "#ffffff" : "#d9e3f1");
      visiblePath.setAttribute("stroke-width", isHighlighted ? "2.5" : "1.8");
      visiblePath.setAttribute("pointer-events", "none");
      group.append(hitPath, visiblePath);
      group.addEventListener("click", event => {
        event.stopPropagation();
        selectRelationship(relationship.id);
      });
      edgeLayer.appendChild(group);
    });
    applyTransform();
  }

  function selectNode(id) {
    selectedId = id;
    selectedRelationshipId = null;
    const node = documentModel.nodes.find(item => item.id === id);
    document.querySelectorAll(".node").forEach(element => {
      element.classList.toggle("selected", element.dataset.nodeId === id);
    });
    renderEdgesOnly();
    if (!node) return;
    const sources = (node.sources || []).map(source => `
      <button class="source-link" data-path="${escapeHtml(source.path)}" data-line="${source.line || 1}">
        ${escapeHtml(source.path)}${source.line ? `:${source.line}` : ""}${source.symbol ? ` · ${escapeHtml(source.symbol)}` : ""}
      </button>
    `).join("");
    const primarySource = (node.sources || [])[0];
    inspector.innerHTML = `
      <div class="inspector">
        <h2>${escapeHtml(node.title)}</h2>
        <dl>
          <dt>ID</dt><dd>${escapeHtml(node.id)}</dd>
          <dt>Kind</dt><dd>${escapeHtml(node.kind)}</dd>
          <dt>State</dt><dd>${escapeHtml(node.verified || "unknown")}</dd>
          <dt>Position</dt><dd>${Math.round(node.position.x)}, ${Math.round(node.position.y)}</dd>
        </dl>
        ${node.summary ? `<p>${escapeHtml(node.summary)}</p>` : ""}
        ${sources || "<p>No source reference.</p>"}
        ${primarySource ? `
          <section class="source-preview" data-node-id="${escapeHtml(node.id)}">
            <div class="source-preview-heading">${escapeHtml(primarySource.path)}:${primarySource.line || 1}</div>
            <pre class="source-preview-content">Loading source preview…</pre>
          </section>
        ` : ""}
      </div>
    `;
    inspector.querySelectorAll(".source-link").forEach(button => {
      button.addEventListener("click", () => {
        vscode.postMessage({
          type: "openSource",
          source: { path: button.dataset.path, line: Number(button.dataset.line) }
        });
      });
    });
    if (primarySource) {
      vscode.postMessage({
        type: "previewSource",
        nodeId: node.id,
        source: { path: primarySource.path, line: primarySource.line || 1 }
      });
    }
  }

  function applySearch() {
    const query = search.value.trim().toLowerCase();
    document.querySelectorAll(".node").forEach(element => {
      const node = documentModel.nodes.find(item => item.id === element.dataset.nodeId);
      const matches = !query || `${node.title} ${node.kind} ${node.summary || ""}`.toLowerCase().includes(query);
      element.classList.toggle("hidden-by-search", !matches);
    });
  }

  function renderMinimap() {
    const content = document.getElementById("minimap-content");
    content.replaceChildren();
    const bounds = graphBounds();
    if (!bounds) return;
    const graphWidth = Math.max(1, bounds.maxX - bounds.minX);
    const graphHeight = Math.max(1, bounds.maxY - bounds.minY);
    const mapScale = Math.min(150 / graphWidth, 90 / graphHeight);
    const offsetX = (150 - graphWidth * mapScale) / 2;
    const offsetY = (90 - graphHeight * mapScale) / 2;
    documentModel.nodes.forEach(node => {
      const mini = document.createElement("div");
      mini.className = "mini-node";
      mini.style.left = `${offsetX + (node.position.x - bounds.minX) * mapScale}px`;
      mini.style.top = `${offsetY + (node.position.y - bounds.minY) * mapScale}px`;
      content.appendChild(mini);
    });
  }

  canvasShell.addEventListener("wheel", event => {
    event.preventDefault();
    const rect = canvasShell.getBoundingClientRect();
    const zoomFactor = event.deltaY > 0 ? 0.88 : 1.14;
    zoomAt(scale * zoomFactor, event.clientX - rect.left, event.clientY - rect.top);
  }, { passive: false });

  document.getElementById("zoom-out").addEventListener("click", () => zoomAt(scale / 1.2));
  document.getElementById("zoom-in").addEventListener("click", () => zoomAt(scale * 1.2));
  document.getElementById("fit-canvas").addEventListener("click", fitGraph);

  let isPanning = false;
  let panStart = null;
  canvasShell.addEventListener("pointerdown", event => {
    if (event.target !== canvasShell && event.target !== edgeLayer && event.target !== canvas) return;
    isPanning = true;
    panStart = { x: event.clientX, y: event.clientY, panX, panY };
    canvasShell.classList.add("panning");
    canvasShell.setPointerCapture(event.pointerId);
  });
  canvasShell.addEventListener("pointermove", event => {
    if (!isPanning) return;
    panX = panStart.panX + event.clientX - panStart.x;
    panY = panStart.panY + event.clientY - panStart.y;
    applyTransform();
  });
  const stopPanning = () => {
    isPanning = false;
    canvasShell.classList.remove("panning");
  };
  canvasShell.addEventListener("pointerup", stopPanning);
  canvasShell.addEventListener("pointercancel", stopPanning);

  search.addEventListener("input", applySearch);
  undoButton.addEventListener("click", () => {
    if (!undoStack.length) return;
    redoStack.push(cloneDocument());
    documentModel = undoStack.pop();
    selectedRelationshipId = null;
    render();
    updateHistoryButtons();
    sendEdit();
  });
  redoButton.addEventListener("click", () => {
    if (!redoStack.length) return;
    undoStack.push(cloneDocument());
    documentModel = redoStack.pop();
    selectedRelationshipId = null;
    render();
    updateHistoryButtons();
    sendEdit();
  });

  window.addEventListener("message", event => {
    const message = event.data;
    if (message.type === "sourcePreview") {
      const preview = inspector.querySelector(".source-preview");
      if (!preview || preview.dataset.nodeId !== message.nodeId) return;
      const content = preview.querySelector(".source-preview-content");
      if (message.error) {
        content.classList.add("source-preview-error");
        content.textContent = message.error;
        return;
      }
      content.classList.remove("source-preview-error");
      content.innerHTML = message.lines.map(({ number, text }) => `
        <span class="source-preview-line${number === message.line ? " active" : ""}">
          <span class="source-preview-number">${number}</span>
          <span class="source-preview-text">${escapeHtml(text)}</span>
        </span>
      `).join("");
      return;
    }
    if (message.type !== "document") return;
    const error = document.getElementById("error");
    if (message.error) {
      documentModel = null;
      canvas.replaceChildren();
      edgeLayer.replaceChildren();
      error.textContent = message.error;
      error.style.display = "block";
      return;
    }
    error.style.display = "none";
    const incomingDocument = JSON.stringify(message.document);
    const isLocalEdit = incomingDocument === pendingLocalDocument;
    pendingLocalDocument = null;
    documentModel = message.document;
    if (!isLocalEdit) {
      undoStack = [];
      redoStack = [];
      selectedId = null;
      selectedRelationshipId = null;
    }
    updateHistoryButtons();
    render();
    if (!hasInitialDocument && documentModel.nodes.length) {
      hasInitialDocument = true;
      fitGraph();
    }
  });
  vscode.postMessage({ type: "ready" });
})();
