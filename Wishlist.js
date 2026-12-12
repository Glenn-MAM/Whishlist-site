// ==========================================
// CONFIGURATION SUPABASE
// ==========================================
const SUPABASE_URL = 'https://xvvfunmupbyhsakrhehi.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_rdRj5iDUOeuovbtq7buqhQ_-vLv_OaZ';

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const TABLE_NAME = 'wishlist_items';

// État global de l'application
let state = {
  items: [],
  isAdmin: false,
  userEmail: '',
  selectedCategory: 'Toutes',
  sortBy: 'alpha', // 'alpha' (par défaut), 'price_asc', 'date_desc', 'date_asc'
  statusFilter: 'all',
  searchQuery: ''
};

// ==========================================
// INITIALISATION & AUTHENTIFICATION
// ==========================================
document.addEventListener('DOMContentLoaded', async () => {
  prepareAuthModalUI();
  bindEvents();

  // Vérifier si une session propriétaire est déjà active
  const { data: { session } } = await db.auth.getSession();
  if (session?.user) {
    state.isAdmin = true;
    state.userEmail = session.user.email || '';
  }

  // Écouter les changements d'état d'authentification
  db.auth.onAuthStateChange((_event, session) => {
    state.isAdmin = Boolean(session?.user);
    state.userEmail = session?.user?.email || '';
    updateAdminUI();
    renderGrid();
  });

  await fetchItems();
});

// Adapte la modale PIN existante de index.html en formulaire Email + Mot de passe
function prepareAuthModalUI() {
  const pinTitle = document.getElementById('pinModalTitle');
  const pinDesc = document.getElementById('pinModalDesc');
  const pinInput = document.getElementById('pinInput');
  const pinForm = document.getElementById('pinForm');
  const changePinBtn = document.getElementById('changePinBtn');

  if (changePinBtn) {
    changePinBtn.classList.add('hidden');
  }

  if (pinTitle) {
    pinTitle.textContent = '🔐 Connexion Propriétaire';
  }
  if (pinDesc) {
    pinDesc.textContent = 'Connectez-vous avec votre compte propriétaire (Supabase Auth) pour ajouter ou abandonner des articles.';
  }

  if (pinInput && pinForm && !document.getElementById('ownerEmailInput')) {
    const emailGroup = document.createElement('div');
    emailGroup.className = 'form-group';
    emailGroup.style.marginBottom = '0.75rem';
    emailGroup.innerHTML = `
      <label for="ownerEmailInput">Adresse e-mail *</label>
      <input type="email" id="ownerEmailInput" placeholder="proprietaire@exemple.com" required autocomplete="username">
    `;

    const passLabel = document.createElement('label');
    passLabel.setAttribute('for', 'pinInput');
    passLabel.textContent = 'Mot de passe *';
    passLabel.style.fontSize = '0.85rem';
    passLabel.style.fontWeight = '600';
    passLabel.style.display = 'block';
    passLabel.style.marginBottom = '0.35rem';

    pinInput.type = 'password';
    pinInput.placeholder = 'Votre mot de passe';
    pinInput.removeAttribute('maxlength');
    pinInput.setAttribute('autocomplete', 'current-password');
    pinInput.parentNode.insertBefore(passLabel, pinInput);
    pinForm.insertBefore(emailGroup, passLabel);
  }
}

// ==========================================
// REQUÊTES SQL VIA SUPABASE
// ==========================================
async function fetchItems() {
  let query = db.from(TABLE_NAME).select('*');

  if (state.sortBy === 'price_asc') {
    query = query.order('price', { ascending: true, nullsFirst: false });
  } else if (state.sortBy === 'date_desc') {
    query = query.order('created_at', { ascending: false });
  } else if (state.sortBy === 'date_asc') {
    query = query.order('created_at', { ascending: true });
  } else {
    query = query.order('name', { ascending: true });
  }

  const { data, error } = await query;

  if (error) {
    console.error('Erreur lors du chargement :', error.message);
    document.getElementById('wishlistGrid').innerHTML = `
      <div class="empty-state">
        Impossible de charger la wishlist (${escapeHtml(error.message)}).
      </div>
    `;
    return;
  }

  state.items = (data || []).map(row => ({
    id: row.id,
    name: row.name,
    category: row.category,
    price: row.price !== null && row.price !== undefined ? Number(row.price) : null,
    link: row.link || '',
    image: row.image || '',
    status: row.status || 'normal',
    buyerName: row.buyer_name || '',
    createdAt: row.created_at
  }));

  renderAll();
}

async function insertItem(newItem) {
  const { error } = await db.from(TABLE_NAME).insert([{
    name: newItem.name,
    category: newItem.category,
    price: newItem.price,
    link: newItem.link || null,
    image: newItem.image || null,
    status: 'normal',
    buyer_name: null
  }]);

  if (error) {
    alert(`Erreur lors de l'ajout : ${error.message}`);
    return false;
  }

  await fetchItems();
  return true;
}

async function markItemPurchased(id, buyerName) {
  const { error } = await db
    .from(TABLE_NAME)
    .update({
      status: 'purchased',
      buyer_name: buyerName
    })
    .eq('id', id)
    .eq('status', 'normal');

  if (error) {
    alert(`Impossible de marquer l'article comme acheté : ${error.message}`);
    return false;
  }

  await fetchItems();
  return true;
}

async function cancelItemPurchase(id) {
  const { error } = await db
    .from(TABLE_NAME)
    .update({
      status: 'normal',
      buyer_name: null
    })
    .eq('id', id)
    .eq('status', 'purchased');

  if (error) {
    alert(`Erreur lors de l'annulation : ${error.message}`);
    return false;
  }

  await fetchItems();
  return true;
}

async function setItemAbandoned(id, shouldAbandon) {
  if (!state.isAdmin) return false;

  const { error } = await db
    .from(TABLE_NAME)
    .update({
      status: shouldAbandon ? 'abandoned' : 'normal',
      buyer_name: null
    })
    .eq('id', id);

  if (error) {
    alert(`Erreur lors du changement d'état : ${error.message}`);
    return false;
  }

  await fetchItems();
  return true;
}

async function deleteItemFromDb(id) {
  if (!state.isAdmin) return false;

  const { error } = await db
    .from(TABLE_NAME)
    .delete()
    .eq('id', id);

  if (error) {
    alert(`Erreur lors de la suppression : ${error.message}`);
    return false;
  }

  await fetchItems();
  return true;
}

// ==========================================
// IMAGE DE SECOURS SVG PAR CATÉGORIE
// ==========================================
function getFallbackImage(category) {
  const palettes = {
    Sport: ['#0284c7', '#38bdf8', '🏃'],
    Musique: ['#7c3aed', '#a78bfa', '🎸'],
    Tech: ['#0f766e', '#2dd4bf', '💻'],
    Livres: ['#b45309', '#fbbf24', '📚']
  };
  const [c1, c2, emoji] = palettes[category] || ['#4f46e5', '#818cf8', '🎁'];

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="400" height="250" viewBox="0 0 400 250">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${c1}"/>
          <stop offset="100%" stop-color="${c2}"/>
        </linearGradient>
      </defs>
      <rect width="400" height="250" fill="url(#bg)"/>
      <text x="50%" y="48%" dominant-baseline="middle" text-anchor="middle" font-size="64">${emoji}</text>
      <text x="50%" y="76%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="16" font-weight="bold" opacity="0.92">${escapeHtml(category)}</text>
    </svg>
  `;

  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

// ==========================================
// ÉCOUTEURS D'ÉVÉNEMENTS
// ==========================================
function bindEvents() {
  // Connexion / Déconnexion Propriétaire
  document.getElementById('toggleAdminBtn').addEventListener('click', async () => {
    if (state.isAdmin) {
      await db.auth.signOut();
      state.isAdmin = false;
      state.userEmail = '';
      updateAdminUI();
      renderGrid();
    } else {
      openLoginModal();
    }
  });

  // Soumission connexion propriétaire (Email + Mot de passe)
  document.getElementById('pinForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const emailInput = document.getElementById('ownerEmailInput');
    const passInput = document.getElementById('pinInput');
    const errorEl = document.getElementById('pinError');

    const email = emailInput ? emailInput.value.trim() : '';
    const password = passInput.value;

    errorEl.classList.add('hidden');

    const { data, error } = await db.auth.signInWithPassword({ email, password });
    if (error) {
      errorEl.textContent = `Connexion refusée : ${error.message}`;
      errorEl.classList.remove('hidden');
      return;
    }

    state.isAdmin = Boolean(data.session?.user);
    state.userEmail = data.session?.user?.email || email;
    closeAllModals();
    updateAdminUI();
    renderGrid();
  });

  // Nouvelle catégorie dans le formulaire d'ajout
  const categorySelect = document.getElementById('itemCategory');
  const newCategoryInput = document.getElementById('newCategoryInput');
  categorySelect.addEventListener('change', () => {
    if (categorySelect.value === '__new__') {
      newCategoryInput.classList.remove('hidden');
      newCategoryInput.required = true;
      newCategoryInput.focus();
    } else {
      newCategoryInput.classList.add('hidden');
      newCategoryInput.required = false;
      newCategoryInput.value = '';
    }
  });

  // Bouton actualiser (remplace la réinitialisation démo locale)
  const resetDemoBtn = document.getElementById('resetDemoBtn');
  if (resetDemoBtn) {
    resetDemoBtn.textContent = '🔄 Actualiser';
    resetDemoBtn.title = 'Recharger les articles depuis la base SQL';
    resetDemoBtn.addEventListener('click', () => {
      fetchItems();
    });
  }

  // Ajout d'un article (Propriétaire uniquement)
  document.getElementById('addItemForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.isAdmin) {
      alert('Seul le propriétaire connecté peut ajouter un article.');
      return;
    }

    const name = document.getElementById('itemName').value.trim();
    let category = categorySelect.value;
    if (category === '__new__') {
      category = newCategoryInput.value.trim();
    }

    const priceRaw = document.getElementById('itemPrice').value;
    const price = priceRaw !== '' ? parseFloat(priceRaw) : null;
    const link = document.getElementById('itemLink').value.trim();
    const image = document.getElementById('itemImage').value.trim();

    if (!name || !category) return;

    const ok = await insertItem({
      name,
      category: capitalize(category),
      price: Number.isNaN(price) ? null : price,
      link,
      image
    });

    if (ok) {
      e.target.reset();
      newCategoryInput.classList.add('hidden');
      newCategoryInput.required = false;
    }
  });

  // Recherche, Filtre d'état et Tri
  document.getElementById('searchInput').addEventListener('input', (e) => {
    state.searchQuery = e.target.value.trim().toLowerCase();
    renderGrid();
  });

  document.getElementById('statusFilter').addEventListener('change', (e) => {
    state.statusFilter = e.target.value;
    renderGrid();
  });

  document.getElementById('sortSelect').addEventListener('change', async (e) => {
    state.sortBy = e.target.value;
    await fetchItems();
  });

  // Confirmation d'achat par un visiteur ou le propriétaire
  document.getElementById('buyForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('buyItemId').value;
    const buyerName = document.getElementById('buyerNameInput').value.trim();
    if (!id || !buyerName) return;

    const ok = await markItemPurchased(id, buyerName);
    if (ok) {
      closeAllModals();
    }
  });

  // Fermeture des modales
  document.querySelectorAll('.close-modal, .modal-backdrop').forEach(el => {
    el.addEventListener('click', closeAllModals);
  });
}

// ==========================================
// RENDU INTERFACE
// ==========================================
function renderAll() {
  updateAdminUI();
  renderCategoryTabs();
  syncCategorySelectOptions();
  renderGrid();
}

function updateAdminUI() {
  const roleBadge = document.getElementById('roleBadge');
  const toggleBtn = document.getElementById('toggleAdminBtn');
  const adminPanel = document.getElementById('adminPanel');

  if (state.isAdmin) {
    roleBadge.textContent = state.userEmail ? `👑 Propriétaire (${state.userEmail})` : '👑 Mode Propriétaire';
    roleBadge.className = 'role-badge owner';
    toggleBtn.textContent = '🚪 Déconnexion';
    adminPanel.classList.remove('hidden');
  } else {
    roleBadge.textContent = '👀 Mode Invité';
    roleBadge.className = 'role-badge guest';
    toggleBtn.textContent = '🔐 Espace Propriétaire';
    adminPanel.classList.add('hidden');
  }
}

function renderCategoryTabs() {
  const container = document.getElementById('categoryTabs');
  const categories = ['Toutes', ...new Set(state.items.map(i => i.category))].sort((a, b) => {
    if (a === 'Toutes') return -1;
    if (b === 'Toutes') return 1;
    return a.localeCompare(b, 'fr');
  });

  if (!categories.includes(state.selectedCategory)) {
    state.selectedCategory = 'Toutes';
  }

  container.innerHTML = categories.map(cat => {
    const count = cat === 'Toutes'
      ? state.items.length
      : state.items.filter(i => i.category === cat).length;
    const activeClass = state.selectedCategory === cat ? 'active' : '';
    return `<button type="button" class="tab-btn ${activeClass}" data-cat="${escapeHtml(cat)}">${escapeHtml(cat)} (${count})</button>`;
  }).join('');

  container.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.selectedCategory = btn.dataset.cat;
      renderCategoryTabs();
      renderGrid();
    });
  });
}

function syncCategorySelectOptions() {
  const select = document.getElementById('itemCategory');
  const baseCats = ['Sport', 'Musique', 'Tech', 'Livres'];
  const existingCats = state.items.map(i => i.category);
  const allCats = [...new Set([...baseCats, ...existingCats])].sort((a, b) => a.localeCompare(b, 'fr'));

  select.innerHTML =
    allCats.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('') +
    `<option value="__new__">+ Nouvelle catégorie...</option>`;
}

function renderGrid() {
  const grid = document.getElementById('wishlistGrid');
  const statsBar = document.getElementById('statsBar');

  let filtered = state.items.filter(item => {
    const matchCat = state.selectedCategory === 'Toutes' || item.category === state.selectedCategory;
    const matchStatus = state.statusFilter === 'all' || item.status === state.statusFilter;
    const matchSearch = !state.searchQuery ||
      item.name.toLowerCase().includes(state.searchQuery) ||
      item.category.toLowerCase().includes(state.searchQuery) ||
      item.buyerName.toLowerCase().includes(state.searchQuery);
    return matchCat && matchStatus && matchSearch;
  });

  filtered.sort((a, b) => {
    if (state.sortBy === 'price_asc') {
      const priceA = a.price !== null && a.price !== undefined ? a.price : Infinity;
      const priceB = b.price !== null && b.price !== undefined ? b.price : Infinity;
      if (priceA !== priceB) return priceA - priceB;
      return a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' });
    }
    if (state.sortBy === 'date_desc') {
      return new Date(b.createdAt) - new Date(a.createdAt);
    }
    if (state.sortBy === 'date_asc') {
      return new Date(a.createdAt) - new Date(b.createdAt);
    }
    return a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' });
  });

  const totalCount = filtered.length;
  const availableCount = filtered.filter(i => i.status === 'normal').length;
  const boughtCount = filtered.filter(i => i.status === 'purchased').length;
  statsBar.textContent = `${totalCount} article(s) affiché(s) — ${availableCount} disponible(s), ${boughtCount} acheté(s)`;

  if (filtered.length === 0) {
    grid.innerHTML = `<div class="empty-state">Aucun article ne correspond à ces critères.</div>`;
    return;
  }

  grid.innerHTML = filtered.map(item => {
    const fallbackSrc = getFallbackImage(item.category);
    const imgSrc = item.image ? escapeHtml(item.image) : fallbackSrc;
    const formattedDate = item.createdAt
      ? new Date(item.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
      : '';

    let statusHtml = '';
    if (item.status === 'normal') {
      statusHtml = `<span class="status-badge status-normal">✨ Disponible</span>`;
    } else if (item.status === 'purchased') {
      statusHtml = `<span class="status-badge status-purchased">✅ Acheté par ${escapeHtml(item.buyerName)}</span>`;
    } else if (item.status === 'abandoned') {
      statusHtml = `<span class="status-badge status-abandoned">🚫 Abandon d'achat</span>`;
    }

    const priceHtml = item.price !== null && item.price !== undefined
      ? `<span class="price-pill">${item.price.toFixed(2).replace('.', ',')} €</span>`
      : '';

    const linkBtnHtml = item.link
      ? `<a href="${escapeHtml(item.link)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline">🔗 Voir le lien</a>`
      : '';

    let buyBtnHtml = '';
    if (item.status === 'normal') {
      buyBtnHtml = `<button type="button" class="btn btn-success" onclick="openBuyModal('${escapeHtml(item.id)}')">🎁 Marquer acheté</button>`;
    } else if (item.status === 'purchased' && state.isAdmin) {
      buyBtnHtml = `<button type="button" class="btn btn-ghost btn-sm" onclick="cancelPurchase('${escapeHtml(item.id)}')">Annuler l'achat</button>`;
    }

    let ownerActionsHtml = '';
    if (state.isAdmin) {
      const abandonBtn = item.status === 'abandoned'
        ? `<button type="button" class="btn btn-outline" onclick="toggleAbandon('${escapeHtml(item.id)}', false)">♻️ Réactiver</button>`
        : `<button type="button" class="btn btn-danger-outline" onclick="toggleAbandon('${escapeHtml(item.id)}', true)">🚫 Abandonner</button>`;

      ownerActionsHtml = `
        <div class="owner-actions">
          ${abandonBtn}
          <button type="button" class="btn btn-ghost" onclick="deleteItem('${escapeHtml(item.id)}')" title="Supprimer définitivement">🗑️ Supprimer</button>
        </div>
      `;
    }

    return `
      <article class="item-card ${item.status === 'abandoned' ? 'is-abandoned' : ''}">
        <div class="item-image-wrap">
          <img src="${imgSrc}" alt="${escapeHtml(item.name)}" onerror="this.onerror=null;this.src='${fallbackSrc}';">
          <span class="category-pill">${escapeHtml(item.category)}</span>
          ${priceHtml}
        </div>
        <div class="item-body">
          <h3 class="item-title">${escapeHtml(item.name)}</h3>
          ${formattedDate ? `<div class="item-meta">Ajouté le ${formattedDate}</div>` : ''}
          ${statusHtml}

          <div class="item-actions">
            <div class="public-actions">
              ${linkBtnHtml}
              ${buyBtnHtml}
            </div>
            ${ownerActionsHtml}
          </div>
        </div>
      </article>
    `;
  }).join('');
}

// ==========================================
// ACTIONS GLOBALES (APPELLÉES DEPUIS LES BOUTONS)
// ==========================================
window.openBuyModal = function(id) {
  const item = state.items.find(i => String(i.id) === String(id));
  if (!item || item.status !== 'normal') return;

  document.getElementById('buyItemId').value = item.id;
  document.getElementById('buyItemTitle').textContent = item.name;
  document.getElementById('buyerNameInput').value = '';
  document.getElementById('buyModal').classList.remove('hidden');
  document.getElementById('buyerNameInput').focus();
};

window.cancelPurchase = async function(id) {
  if (!state.isAdmin) return;
  const item = state.items.find(i => String(i.id) === String(id));
  if (!item || item.status !== 'purchased') return;

  if (confirm(`Annuler la réservation de "${item.name}" par ${item.buyerName} ?`)) {
    await cancelItemPurchase(id);
  }
};

window.toggleAbandon = async function(id, shouldAbandon) {
  if (!state.isAdmin) return;
  await setItemAbandoned(id, shouldAbandon);
};

window.deleteItem = async function(id) {
  if (!state.isAdmin) return;
  const item = state.items.find(i => String(i.id) === String(id));
  if (!item) return;

  if (confirm(`Supprimer définitivement "${item.name}" de la wishlist ?`)) {
    await deleteItemFromDb(id);
  }
};

// ==========================================
// MODALES & UTILITAIRES
// ==========================================
function openLoginModal() {
  const emailInput = document.getElementById('ownerEmailInput');
  const passInput = document.getElementById('pinInput');
  const errorEl = document.getElementById('pinError');

  if (errorEl) errorEl.classList.add('hidden');
  if (emailInput) emailInput.value = '';
  if (passInput) passInput.value = '';

  document.getElementById('pinModal').classList.remove('hidden');
  if (emailInput) {
    emailInput.focus();
  } else if (passInput) {
    passInput.focus();
  }
}

function closeAllModals() {
  document.querySelectorAll('.modal').forEach(m => m.classList.add('hidden'));
}

function capitalize(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function escapeHtml(text) {
  if (text === null || text === undefined) return '';
  const div = document.createElement('div');
  div.textContent = String(text);
  return div.innerHTML;
}
