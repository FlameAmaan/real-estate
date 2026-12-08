const $ = selector => document.querySelector(selector);
const currency = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', maximumFractionDigits: 2, minimumFractionDigits: 0,
});
const iconPaths = {
  diagonal: 'M5 15 15 5M7 5h8v8',
  pin: 'M16 8c0 4-6 9-6 9S4 12 4 8a6 6 0 0 1 12 0ZM12 8a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  home: 'm2 9 8-6 8 6M4 8v9h12V8M8 17v-5h4v5',
  tag: 'M2 3h7l9 9-6 6-9-9V3ZM6 6h.1',
  search: 'M14 9a5 5 0 1 1-10 0 5 5 0 0 1 10 0Zm-1 4 4 4',
  close: 'm5 5 10 10M15 5 5 15',
  plus: 'M10 4v12M4 10h12',
  upload: 'M4 13v4h12v-4M10 13V3M6 7l4-4 4 4',
  bed: 'M2 16V6m16 10v-3a2 2 0 0 0-2-2H2m0 3h16M6 11V8h4v3',
  key: 'M12.5 3a4.5 4.5 0 0 0-4.3 5.8L3 14v3h3v-2h2v-2l2-2A4.5 4.5 0 1 0 12.5 3ZM14 6h.1',
  bath: 'M2 10h16l-2 6H4l-2-6Zm3 0V5a2 2 0 0 1 4 0M5 16v2m10-2v2',
  area: 'M3 8V3h5m4 0h5v5m0 4v5h-5m-4 0H3v-5',
};

function icon(name) {
  const namespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(namespace, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(namespace, 'path');
  path.setAttribute('d', iconPaths[name]);
  svg.append(path);
  return svg;
}

function element(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

function button(label, className, action) {
  const node = element('button', className, label);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

function photo(listing, className = '', decorative = false) {
  const missing = () => element('div', `photo-placeholder ${className}`, decorative ? '' : 'Photo unavailable');
  if (!listing.image) return missing();
  const image = element('img', className);
  image.src = listing.image;
  image.alt = decorative ? '' : listing.title;
  image.loading = 'lazy';
  image.addEventListener('error', () => image.replaceWith(missing()), { once: true });
  return image;
}

async function api(path, method = 'GET', payload) {
  const options = { method };
  if (payload !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(payload);
  }
  const response = await fetch('/api' + path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

async function withFeedback(buttonNode, note, action) {
  if (buttonNode.disabled) return;
  buttonNode.disabled = true;
  note.textContent = '';
  try {
    await action();
  } catch (error) {
    note.textContent = error.message || 'Something went wrong. Please try again.';
  } finally {
    buttonNode.disabled = false;
  }
}

function priceText(listing) {
  return currency.format(listing.price) + (['For rent', 'For lease', 'Leased'].includes(listing.status) ? '/mo' : '');
}

function listingMeta(listing) {
  const specs = element('div', 'property-meta');
  if (listing.type !== 'Land') {
    specs.append(
      element('span', '', icon('bed'), `${listing.beds} beds`),
      element('span', '', icon('bath'), `${listing.baths} baths`),
    );
  }
  specs.append(element('span', '', icon('area'), `${listing.area.toLocaleString('en-US')} sq ft`));
  return specs;
}

function listingPhotos(listing) {
  return listing?.photos ?? (listing?.image ? [listing.image] : []);
}

function gallery(listing) {
  const photos = listingPhotos(listing);
  if (photos.length < 2) return photo(listing, 'detail-photo');
  let index = 0;
  const frame = element('div');
  const count = element('span', 'gallery-count');
  count.setAttribute('aria-live', 'polite');
  function show(offset) {
    index = (index + offset + photos.length) % photos.length;
    frame.replaceChildren(photo({ ...listing, image: photos[index], title: `${listing.title}, photo ${index + 1}` }, 'detail-photo'));
    count.textContent = `${index + 1} / ${photos.length}`;
  }
  const controls = element('div', 'gallery-controls',
    button('Previous photo', 'button outline', () => show(-1)), count,
    button('Next photo', 'button outline', () => show(1)));
  show(0);
  return element('div', 'gallery', frame, controls);
}

function openProperty(listing) {
  const dialog = $('#property-dialog');
  const title = element('h2', '', listing.title);
  title.id = 'detail-title';
  const contact = button('Ask about this property', 'button accent', () => {
    dialog.close();
    selectedProperty = listing.id;
    const note = $('#contact-property');
    note.replaceChildren(document.createTextNode(`About ${listing.title} `), button('Clear', 'button outline', clearProperty));
    note.hidden = false;
    window.location.hash = '#contact';
    $('#contact').scrollIntoView();
    $('#contact-form [name="message"]').focus({ preventScroll: true });
  });
  contact.append(icon('diagonal'));
  if (['Sold', 'Leased'].includes(listing.status)) contact.hidden = true;
  $('#property-detail').replaceChildren(
    gallery(listing),
    element('div', 'detail-copy',
      element('p', 'property-location', icon('pin'), `${listing.location} · ${listing.status} · ${listing.type}`),
      title, element('p', 'property-price', priceText(listing)), listingMeta(listing),
      element('p', 'detail-description', listing.description), contact),
  );
  dialog.showModal();
}

function propertyCard(listing) {
  const image = element('div', 'property-media', photo(listing), element('span', 'property-tag', listing.status));
  const name = element('h3', '', button(listing.title, 'card-link', () => openProperty(listing)));
  const body = element('div', 'property-content',
    element('p', 'property-location', icon('pin'), listing.location),
    element('div', 'property-title', name, element('span', 'property-price', priceText(listing))),
    listingMeta(listing),
  );
  return element('article', 'property-card', image, body);
}

let publicListings;
let selectedProperty;

function clearProperty() {
  selectedProperty = undefined;
  $('#contact-property').hidden = true;
}

function matchesBedrooms(listing, bedrooms) {
  if (!bedrooms) return true;
  if (['Land', 'Commercial'].includes(listing.type)) return false;
  if (bedrooms === '5+') return listing.beds >= 5;
  return listing.beds === Number(bedrooms);
}

function renderProperties() {
  if (!publicListings) return;
  const form = new FormData($('#filters'));
  const keyword = form.get('keyword').trim().toLowerCase();
  const type = form.get('type');
  const status = form.get('status');
  const bedrooms = form.get('bedrooms');
  const range = form.get('price');
  const [min, max] = range.split(':');
  const matches = publicListings.filter(listing =>
    (!keyword || `${listing.title} ${listing.location}`.toLowerCase().includes(keyword)) &&
    (!type || listing.type === type) &&
    (!status || listing.status === status) &&
    matchesBedrooms(listing, bedrooms) &&
    (!range || (listing.price >= Number(min) && (!max || listing.price < Number(max)))),
  );
  $('#property-grid').replaceChildren(...matches.map(propertyCard));
  const result = $('#result-status');
  result.hidden = !keyword && !type && !status && !bedrooms && !range && matches.length > 0;
  result.textContent = matches.length
    ? `${matches.length} ${matches.length === 1 ? 'property' : 'properties'} found`
    : 'No properties match your search.';
}

async function initPublic() {
  $('#public-site').hidden = false;
  $('#filters').addEventListener('submit', event => {
    event.preventDefault();
    renderProperties();
    $('#properties').scrollIntoView();
  });
  $('#show-all').addEventListener('click', () => {
    $('#filters').reset();
    renderProperties();
  });
  const contact = $('#contact-form');
  contact.addEventListener('submit', event => {
    event.preventDefault();
    const note = $('#contact-status');
    withFeedback(contact.querySelector('button[type="submit"]'), note, async () => {
      const payload = Object.fromEntries(new FormData(contact));
      await api('/contact', 'POST', { ...payload, listingId: selectedProperty });
      contact.reset();
      clearProperty();
      note.textContent = 'Message sent. Thanks for getting in touch.';
    });
  });
  try {
    publicListings = await api('/listings');
    renderProperties();
  } catch {
    $('#result-status').hidden = false;
    $('#result-status').textContent = 'Could not load properties. Try refreshing the page.';
  }
}

const editor = $('#editor');
const editorForm = $('#editor-form');
const saveProperty = editorForm.querySelector('button[type="submit"]');
const photoInput = $('#property-photos');
const photoDrop = $('#photo-drop');
const photoStatus = $('#photo-status');
const photoPreviews = $('#photo-previews');
const deleteDialog = $('#delete-dialog');
const maxPhotos = 8;
const maxPhotoBytes = 5 * 1024 * 1024;
const photoTypes = ['image/jpeg', 'image/png', 'image/webp'];
let selectedPhotos = [];
let editedId;
let deletedId;

function renderPhotoPreviews() {
  photoPreviews.replaceChildren(...selectedPhotos.map((selection, index) => {
    const image = element('img');
    image.src = selection.url;
    image.alt = selection.file?.name || `Saved photo ${index + 1}`;
    const remove = button('', 'photo-remove', () => {
      if (saveProperty.disabled) return;
      if (selection.file) URL.revokeObjectURL(selection.url);
      selectedPhotos.splice(index, 1);
      photoStatus.textContent = '';
      renderPhotoPreviews();
      const buttons = photoPreviews.querySelectorAll('button');
      (buttons[Math.min(index, buttons.length - 1)] || photoInput).focus();
    });
    remove.setAttribute('aria-label', `Remove photo ${index + 1}`);
    remove.append(icon('close'));
    const preview = element('li', 'photo-preview', image, remove);
    if (index === 0) preview.append(element('span', 'cover-label', 'Cover'));
    return preview;
  }));
}

function addPhotos(files) {
  if (saveProperty.disabled) return;
  const messages = new Set();
  for (const file of files) {
    if (selectedPhotos.length >= maxPhotos) {
      messages.add(`You can add up to ${maxPhotos} photos.`);
      break;
    }
    if (!photoTypes.includes(file.type)) {
      messages.add('Choose JPG, PNG, or WebP photos.');
    } else if (!file.size || file.size > maxPhotoBytes) {
      messages.add('Each photo must be non-empty and 5 MB or smaller.');
    } else if (!selectedPhotos.some(({ file: chosen }) =>
      chosen && chosen.name === file.name && chosen.size === file.size && chosen.lastModified === file.lastModified)) {
      selectedPhotos.push({ file, url: URL.createObjectURL(file) });
    }
  }
  photoStatus.textContent = [...messages].join(' ');
  renderPhotoPreviews();
}

function resetPhotos(listing) {
  for (const { file, url } of selectedPhotos) if (file) URL.revokeObjectURL(url);
  selectedPhotos = listingPhotos(listing).map(url => ({ url }));
  photoStatus.textContent = '';
  photoDrop.classList.remove('drag-over');
  renderPhotoPreviews();
}

function photoPayload({ file, url }) {
  if (!file) return url;
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ content: reader.result.split(',')[1] });
    reader.onerror = () => reject(new Error(`Could not read ${file.name}. Remove it and choose the file again.`));
    reader.readAsDataURL(file);
  });
}

function openEditor(listing) {
  editorForm.reset();
  resetPhotos(listing);
  editedId = listing?.id;
  $('#editor-title').textContent = listing ? 'Edit property' : 'Add property';
  $('#editor-status').textContent = '';
  if (listing) {
    for (const field of editorForm.elements) {
      if (field.name) field.value = listing[field.name];
    }
  }
  editor.showModal();
}

function openDelete(listing) {
  deletedId = listing.id;
  $('#delete-description').textContent = `${listing.title} will be permanently removed.`;
  $('#delete-status').textContent = '';
  deleteDialog.showModal();
}

function renderAdminListing(listing) {
  const info = element('div', '', element('strong', '', listing.title),
    element('p', '', `${listing.location} · ${listing.status} · ${priceText(listing)}`));
  return element('article', 'admin-item', photo(listing, '', true), info,
    button('Edit', 'button outline', () => openEditor(listing)),
    button('Delete', 'button outline text-danger', () => openDelete(listing)),
  );
}

function renderInquiry(inquiry) {
  const email = element('a', '', inquiry.email);
  email.href = 'mailto:' + inquiry.email;
  const date = new Date(inquiry.createdAt).toLocaleString();
  return element('article', 'inquiry',
    element('strong', '', inquiry.name),
    element('p', '', email, inquiry.phone ? ' · ' + inquiry.phone : ''),
    element('small', '', inquiry.property ? `${inquiry.property} · ${date}` : date),
    element('p', '', inquiry.message),
  );
}

async function refreshAdmin(message = '') {
  const [listings, inquiries] = await Promise.all([api('/admin/listings'), api('/admin/inquiries')]);
  $('#admin-list').replaceChildren(...listings.map(renderAdminListing));
  if (!listings.length) $('#admin-list').append(element('p', '', 'No properties yet.'));
  $('#inquiry-list').replaceChildren(...inquiries.map(renderInquiry));
  if (!inquiries.length) $('#inquiry-list').append(element('p', '', 'No inquiries yet.'));
  $('#admin-status').textContent = message;
}

function showDashboard(signedIn) {
  $('#login-panel').hidden = signedIn;
  $('#dashboard').hidden = !signedIn;
}

async function finishUpdate(message) {
  try {
    await refreshAdmin(message);
  } catch {
    $('#admin-status').textContent = message + ' Refresh the page to reload the dashboard.';
  }
}

async function initAdmin() {
  document.title = 'Manage Properties | Fieldstone Real Estate';
  $('#admin-site').hidden = false;
  const login = $('#login-form');
  login.addEventListener('submit', event => {
    event.preventDefault();
    withFeedback(login.querySelector('button'), $('#login-status'), async () => {
      await api('/admin/session', 'POST', Object.fromEntries(new FormData(login)));
      await refreshAdmin();
      login.reset();
      showDashboard(true);
    });
  });
  $('#logout').addEventListener('click', event => {
    withFeedback(event.currentTarget, $('#admin-status'), async () => {
      await api('/admin/session', 'DELETE');
      $('#admin-list').replaceChildren();
      $('#inquiry-list').replaceChildren();
      showDashboard(false);
    });
  });
  $('#new-listing').addEventListener('click', () => openEditor());
  photoInput.addEventListener('change', () => {
    addPhotos(photoInput.files);
    photoInput.value = '';
  });
  photoDrop.addEventListener('dragover', event => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    photoDrop.classList.add('drag-over');
  });
  photoDrop.addEventListener('dragleave', () => photoDrop.classList.remove('drag-over'));
  editor.addEventListener('dragover', event => {
    if (event.dataTransfer.types.includes('Files')) event.preventDefault();
  });
  editor.addEventListener('drop', event => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    photoDrop.classList.remove('drag-over');
    if (photoDrop.contains(event.target)) addPhotos(event.dataTransfer.files);
  });
  editor.addEventListener('cancel', event => {
    if (saveProperty.disabled) event.preventDefault();
  });
  editor.addEventListener('close', () => {
    if (!editor.open) resetPhotos();
  });
  editorForm.addEventListener('submit', event => {
    event.preventDefault();
    withFeedback(saveProperty, $('#editor-status'), async () => {
      const fields = Object.fromEntries(new FormData(editorForm));
      for (const key of ['price', 'area', 'beds', 'baths']) fields[key] = Number(fields[key]);
      $('#editor-status').textContent = 'Saving property…';
      fields.photos = await Promise.all(selectedPhotos.map(photoPayload));
      const id = editedId;
      await api(id ? '/admin/listings/' + id : '/admin/listings', id ? 'PATCH' : 'POST', fields);
      editor.close();
      await finishUpdate(id ? 'Property updated.' : 'Property created.');
    });
  });
  $('#delete-listing').addEventListener('click', event => {
    withFeedback(event.currentTarget, $('#delete-status'), async () => {
      await api('/admin/listings/' + deletedId, 'DELETE');
      deleteDialog.close();
      await finishUpdate('Property deleted.');
    });
  });
  try {
    const { authenticated } = await api('/admin/session');
    if (authenticated) await refreshAdmin();
    showDashboard(authenticated);
  } catch (error) {
    showDashboard(false);
    $('#login-status').textContent = error.message;
  }
}

for (const node of document.querySelectorAll('[data-icon]')) node.append(icon(node.dataset.icon));
for (const node of document.querySelectorAll('[data-close]')) {
  node.addEventListener('click', () => {
    const dialog = node.closest('dialog');
    if (dialog !== editor || !saveProperty.disabled) dialog.close();
  });
}
if (window.location.pathname === '/admin') initAdmin();
else initPublic();
