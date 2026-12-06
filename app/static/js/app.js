const dashboard = document.querySelector(".dashboard");
const role = dashboard?.dataset.role;
let landlordListingsById = new Map();
let adminListingsById = new Map();
let listingFormSnapshot = null;
const pendingForms = new WeakSet();
const requestTimeoutMs = 15000;
const loadVersions = new Map();
let activeAction = null;
let toastTimeout = null;

function beginLoad(key) {
  const version = (loadVersions.get(key) || 0) + 1;
  loadVersions.set(key, version);
  return version;
}

function isCurrentLoad(key, version) {
  return loadVersions.get(key) === version;
}

function showModal(element) {
  if (window.bootstrap?.Modal) {
    window.bootstrap.Modal.getOrCreateInstance(element).show();
    return;
  }
  element.classList.add("fallback-modal");
  element.classList.add("show");
  element.style.display = "block";
  element.setAttribute("aria-hidden", "false");
  element.setAttribute("aria-modal", "true");
  document.body.classList.add("modal-open");
  element.querySelector("button, input, textarea, select")?.focus();
}

function hideModal(element) {
  if (!element) return Promise.resolve();
  if (window.bootstrap?.Modal) {
    const instance = window.bootstrap.Modal.getOrCreateInstance(element);
    if (!element.classList.contains("show")) return Promise.resolve();
    return new Promise((resolve) => {
      const onShown = () => {
        if (element.classList.contains("show")) instance.hide();
      };
      const onHidden = () => {
        element.removeEventListener("shown.bs.modal", onShown);
        resolve();
      };
      element.addEventListener("hidden.bs.modal", onHidden, { once: true });
      element.addEventListener("shown.bs.modal", onShown, { once: true });
      instance.hide();
    });
  }
  element.classList.remove("fallback-modal");
  element.classList.remove("show");
  element.style.display = "none";
  element.setAttribute("aria-hidden", "true");
  element.removeAttribute("aria-modal");
  if (!document.querySelector(".modal.show")) {
    document.body.classList.remove("modal-open");
  }
  return Promise.resolve();
}

function requestAction(config, execute) {
  const modal = document.querySelector("#actionModal");
  if (!modal) return Promise.reject(new Error("Action confirmation is unavailable."));

  document.querySelector("#actionModalTitle").textContent = config.title;
  document.querySelector("#actionModalMessage").textContent = config.message;
  const reasonField = document.querySelector("#actionReasonField");
  const reason = document.querySelector("#actionReason");
  const confirm = document.querySelector("#actionConfirm");
  reasonField.hidden = !config.reasonLabel;
  reason.required = Boolean(config.reasonRequired);
  reason.value = "";
  document.querySelector("#actionReasonLabel").textContent = config.reasonLabel || "Reason";
  document.querySelector("#actionModalError").hidden = true;
  document.querySelector("#actionModalError").textContent = "";
  confirm.textContent = config.confirmLabel || "Continue";
  confirm.classList.toggle("btn-danger", Boolean(config.danger));
  confirm.classList.toggle("btn-primary", !config.danger);

  return new Promise((resolve) => {
    activeAction = { execute, resolve, reasonRequired: Boolean(config.reasonRequired) };
    showModal(modal);
    if (config.reasonLabel) reason.focus();
    else confirm.focus();
  });
}

async function finishAction(accepted, shouldHide = true) {
  if (!activeAction) return;
  const action = activeAction;
  activeAction = null;
  if (shouldHide) await hideModal(document.querySelector("#actionModal"));
  action.resolve(accepted);
}

function setBusy(button, busy) {
  if (!button) return;
  if (busy) {
    button.dataset.wasDisabled = String(button.disabled);
    button.dataset.originalText = button.textContent;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.textContent = "Please wait…";
  } else {
    button.disabled = button.dataset.wasDisabled === "true";
    delete button.dataset.wasDisabled;
    button.textContent = button.dataset.originalText || button.textContent;
    delete button.dataset.originalText;
    button.removeAttribute("aria-busy");
  }
}

async function withBusy(button, operation) {
  setBusy(button, true);
  try {
    return await operation();
  } finally {
    setBusy(button, false);
  }
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function showToast(title, message, kind = "success") {
  const titleNode = document.querySelector("#toastTitle");
  const bodyNode = document.querySelector("#toastContent");
  const toastNode = document.querySelector("#appToast");
  if (!titleNode || !bodyNode || !toastNode) return;
  titleNode.textContent = title;
  bodyNode.textContent = message;
  toastNode.classList.toggle("toast-error", kind === "danger");
  if (window.bootstrap?.Toast) {
    window.bootstrap.Toast.getOrCreateInstance(toastNode).show();
  } else {
    window.clearTimeout(toastTimeout);
    toastNode.classList.add("show");
    toastTimeout = window.setTimeout(() => toastNode.classList.remove("show"), 4000);
  }
}

async function api(path, options = {}) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), requestTimeoutMs);
  try {
    const response = await fetch(path, {
      ...options,
      signal: controller.signal,
      credentials: "same-origin",
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {}),
      },
    });
    let data = {};
    try {
      data = await response.json();
    } catch {
      data = {};
    }
    if (response.status === 401) {
      window.location.assign("/login");
      throw new Error(data.detail || "Please sign in again");
    }
    if (!response.ok) {
      throw new Error(data.detail || `The request failed (${response.status})`);
    }
    return data;
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error("The request timed out. Please try again.");
    }
    if (error instanceof TypeError) {
      throw new Error("Unable to reach the server. Check your connection and try again.");
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

function statusClass(status) {
  return String(status || "unknown").toLowerCase().replace(/[^a-z]+/g, "-");
}

function formatArea(area) {
  return area === "st_augustine" ? "St. Augustine" : area === "mount_hope" ? "Mount Hope" : String(area || "");
}

function listingPhotos(listing) {
  return String(listing.photos || "")
    .split(",")
    .map((photo) => photo.trim())
    .filter(Boolean);
}

function statusBadge(status) {
  return `<span class="status-badge status-${statusClass(status)}">${escapeHtml(status)}</span>`;
}

function listingCard(listing, actions = "") {
  const photos = listingPhotos(listing);
  const amenities = String(listing.amenities || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const photo = photos[0]
    ? `<img src="${escapeHtml(photos[0])}" alt="Photo of ${escapeHtml(listing.title)}" loading="lazy">`
    : `<div class="listing-photo-placeholder" aria-label="No property photo available"><span>${escapeHtml(formatArea(listing.area))}</span></div>`;

  return `
    <article class="listing-card" id="listing-${Number(listing.id)}">
      <div class="listing-photo">${photo}</div>
      <div class="listing-card-body">
        <div class="listing-card-heading">
          <h3>${escapeHtml(listing.title)}</h3>
          ${role === "admin" || role === "landlord" ? statusBadge(listing.status) : ""}
        </div>
        <p class="listing-area">${escapeHtml(formatArea(listing.area))}</p>
        <p class="listing-price">$${Number(listing.price).toLocaleString()} <span>/ month</span></p>
        <div class="listing-facts">
          <span>${Number(listing.bedrooms) || 0} bed</span>
          <span>${Number(listing.bathrooms) || 0} bath</span>
          ${listing.has_kitchen ? "<span>Kitchen</span>" : ""}
        </div>
        ${amenities.length ? `<div class="amenity-list">${amenities.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}</div>` : ""}
        ${listing.feedback ? `<p class="listing-feedback"><strong>${feedbackLabel(listing)}:</strong> ${escapeHtml(listing.feedback)}</p>` : ""}
        ${listing.deactivated_by ? `<p class="listing-feedback"><strong>Deactivated by ${escapeHtml(listing.deactivated_by)}:</strong> ${escapeHtml(listing.deactivation_reason || "No reason provided")}</p>` : ""}
        ${actions}
      </div>
    </article>`;
}

function loading(container) {
  if (container) container.innerHTML = `<div class="loading-state">Loading…</div>`;
}

function emptyState(container, title, message) {
  if (container) {
    container.innerHTML = `<div class="empty-state"><h3>${escapeHtml(title)}</h3><p>${escapeHtml(message)}</p></div>`;
  }
}

function errorState(container, error) {
  if (container) {
    container.innerHTML = `<div class="error-state"><h3>Unable to load</h3><p>${escapeHtml(error.message)}</p></div>`;
  }
}

// Feedback on a pending listing is from an earlier review: a provisional
// approval the landlord revised, or a rejection they resubmitted.
function feedbackLabel(listing) {
  return listing.status === "pending" ? "Previous feedback" : "Feedback";
}

function openListingModal(listing) {
  const photos = listingPhotos(listing);
  const gallery = photos.length
    ? `<div class="listing-gallery">${photos.map((photo) => `<img src="${escapeHtml(photo)}" alt="Photo of ${escapeHtml(listing.title)}">`).join("")}</div>`
    : `<div class="listing-gallery-placeholder">No property photos available</div>`;
  const body = document.querySelector("#listingModalBody");
  if (!body) return;
  body.innerHTML = `
    ${gallery}
    <div class="listing-detail-heading">
      <div>
        <p class="listing-area">${escapeHtml(formatArea(listing.area))}</p>
        <h3>${escapeHtml(listing.title)}</h3>
      </div>
      ${statusBadge(listing.status)}
    </div>
    <p class="listing-detail-price">$${Number(listing.price).toLocaleString()} <span>/ month</span></p>
    <div class="listing-facts detail-facts">
      <span>${Number(listing.bedrooms) || 0} bedrooms</span>
      <span>${Number(listing.bathrooms) || 0} bathrooms</span>
      <span>${listing.has_kitchen ? "Kitchen" : "No kitchen listed"}</span>
    </div>
    ${listing.description ? `<p class="listing-description">${escapeHtml(listing.description)}</p>` : ""}
    ${listing.feedback ? `<div class="detail-block"><h4>${feedbackLabel(listing)}</h4><p class="listing-description">${escapeHtml(listing.feedback)}</p></div>` : ""}
    ${listing.amenities ? `<div class="detail-block"><h4>Amenities</h4><div class="amenity-list">${String(listing.amenities).split(",").map((item) => item.trim()).filter(Boolean).map((item) => `<span>${escapeHtml(item)}</span>`).join("")}</div></div>` : ""}
    ${role === "student" ? `
      <div class="detail-actions">
        <button class="btn btn-primary" type="button" data-action="message" data-id="${listing.id}">Message landlord</button>
        <button class="btn btn-outline-danger" type="button" data-action="report" data-id="${listing.id}">Report listing</button>
      </div>` : ""}
    <div class="detail-contact">
      <strong>Contact</strong>
      <span>${escapeHtml(listing.contact_phone || "")}</span>
      <span>${escapeHtml(listing.contact_email || "")}</span>
    </div>`;
  showModal(document.querySelector("#listingModal"));
}

async function loadStudentListings() {
  const container = document.querySelector("#studentListings");
  const loadVersion = beginLoad("studentListings");
  loading(container);
  const area = document.querySelector("#filterArea")?.value || "";
  const maxPrice = document.querySelector("#filterPrice")?.value || "";
  const amenity = document.querySelector("#filterAmenity")?.value || "";
  const params = new URLSearchParams();
  if (area) params.set("area", area);
  if (maxPrice) params.set("max_price", maxPrice);
  if (amenity) params.set("amenity", amenity);
  try {
    const data = await api(`/api/student/listings${params.size ? `?${params}` : ""}`);
    if (!isCurrentLoad("studentListings", loadVersion)) return;
    if (!data.listings.length) {
      emptyState(container, "No listings found", "Try changing or clearing your filters.");
      return;
    }
    container.innerHTML = data.listings.map((listing) => listingCard(listing, `
      <button class="btn btn-outline-primary card-action" type="button" data-action="detail" data-id="${listing.id}">View details</button>
    `)).join("");
  } catch (error) {
    if (isCurrentLoad("studentListings", loadVersion)) errorState(container, error);
  }
}

async function loadStudentMessages() {
  const container = document.querySelector("#studentMessages");
  const loadVersion = beginLoad("studentMessages");
  loading(container);
  try {
    const data = await api("/api/student/messages");
    if (!isCurrentLoad("studentMessages", loadVersion)) return;
    if (!data.messages.length) {
      emptyState(container, "No messages yet", "Message a landlord from a listing detail page.");
      return;
    }
    const groups = new Map();
    data.messages.forEach((message) => {
      if (!groups.has(message.listing_id)) groups.set(message.listing_id, []);
      groups.get(message.listing_id).push(message);
    });
    container.innerHTML = [...groups.entries()].map(([listingId, messages]) => `
      <article class="message-thread">
        <div class="message-thread-heading">
          <h3>Listing #${listingId}</h3>
          <button class="btn btn-outline-primary" type="button" data-action="message" data-id="${listingId}">Send message</button>
        </div>
        ${messages.map((message) => `
          <div class="message-bubble ${message.sender_role === "landlord" ? "from-landlord" : "from-student"}">
            <strong>${message.sender_role === "landlord" ? "Landlord" : "You"}</strong>
            <p>${escapeHtml(message.body)}</p>
            <time>${escapeHtml(message.created_at)}</time>
          </div>`).join("")}
      </article>`).join("");
  } catch (error) {
    if (isCurrentLoad("studentMessages", loadVersion)) errorState(container, error);
  }
}

async function openStudentMessage(listingId) {
  const body = document.querySelector("#listingModalBody");
  if (!body) return;
  body.innerHTML = `<div class="loading-state">Preparing message…</div>`;
  showModal(document.querySelector("#listingModal"));
  let listing;
  try {
    listing = (await api(`/api/student/listings/${listingId}`)).listing;
  } catch (error) {
    body.innerHTML = `<div class="error-state"><h3>Unable to start a message</h3><p>${escapeHtml(error.message)}</p></div>`;
    return;
  }
  body.innerHTML = `
    <h3>Message landlord</h3>
    <p>About <strong>${escapeHtml(listing.title)}</strong></p>
    <form id="studentMessageForm" data-listing-id="${listingId}">
      <div class="field">
        <label for="messageBody">Message</label>
        <textarea id="messageBody" class="form-control" rows="5" required></textarea>
      </div>
      <button class="btn btn-primary" type="submit">Send message</button>
    </form>`;
  body.querySelector("textarea")?.focus();
}

async function openStudentReport(listingId) {
  const body = document.querySelector("#listingModalBody");
  if (!body) return;
  body.innerHTML = `
    <h3>Report listing</h3>
    <form id="studentReportForm" data-listing-id="${listingId}">
      <div class="field">
        <label for="reportReason">Reason</label>
        <textarea id="reportReason" class="form-control" rows="5" required></textarea>
      </div>
      <button class="btn btn-danger" type="submit">Submit report</button>
    </form>`;
  showModal(document.querySelector("#listingModal"));
}

async function loadLandlordListings() {
  const container = document.querySelector("#landlordListings");
  const loadVersion = beginLoad("landlordListings");
  loading(container);
  try {
    const data = await api("/api/landlord/listings");
    if (!isCurrentLoad("landlordListings", loadVersion)) return;
    landlordListingsById = new Map(data.listings.map((listing) => [listing.id, listing]));
    if (!data.listings.length) {
      emptyState(container, "No listings yet", "Create your first accommodation listing.");
      return;
    }
    container.innerHTML = data.listings.map((listing) => {
      let actions = "";
      if (listing.status === "verified") {
        actions += `<button class="btn btn-success card-action" type="button" data-action="transition" data-id="${listing.id}" data-transition="activate">Activate</button>`;
        actions += `<button class="btn btn-outline-secondary card-action" type="button" data-action="transition" data-id="${listing.id}" data-transition="deactivate">Deactivate</button>`;
      }
      if (listing.status === "active") {
        actions += `<button class="btn btn-outline-secondary card-action" type="button" data-action="transition" data-id="${listing.id}" data-transition="deactivate">Deactivate</button>`;
      }
      if (listing.status === "inactive" && listing.deactivated_by === "landlord") {
        actions += `<button class="btn btn-success card-action" type="button" data-action="transition" data-id="${listing.id}" data-transition="activate">Reactivate</button>`;
      }
      if (listing.status === "rejected" && listing.edited_after_rejection) {
        actions += `<button class="btn btn-primary card-action" type="button" data-action="transition" data-id="${listing.id}" data-transition="resubmit">Resubmit</button>`;
      }
      actions += `<button class="btn btn-outline-primary card-action" type="button" data-action="edit" data-id="${listing.id}">Edit</button>`;
      actions += `<button class="btn btn-outline-danger card-action" type="button" data-action="delete" data-id="${listing.id}">Delete</button>`;
      actions += `<button class="btn btn-outline-secondary card-action" type="button" data-action="messages" data-id="${listing.id}">Messages</button>`;
      return listingCard(listing, `<div class="card-actions">${actions}</div>`);
    }).join("");
  } catch (error) {
    if (isCurrentLoad("landlordListings", loadVersion)) errorState(container, error);
  }
}

function openListingForm(listing = null) {
  document.querySelector("#listingForm").reset();
  document.querySelector("#listingId").value = listing?.id || "";
  document.querySelector("#listingFormTitle").textContent = listing ? "Edit listing" : "Add listing";
  if (listing) {
    for (const [key, id] of [
      ["title", "listingTitle"], ["area", "listingArea"], ["price", "listingPrice"],
      ["bedrooms", "listingBedrooms"], ["bathrooms", "listingBathrooms"],
      ["amenities", "listingAmenities"], ["contact_phone", "listingPhone"],
      ["contact_email", "listingEmail"], ["photos", "listingPhotos"], ["description", "listingDescription"],
    ]) {
      const field = document.querySelector(`#${id}`);
      if (field) field.value = listing[key] ?? "";
    }
    document.querySelector("#listingKitchen").value = String(Boolean(listing.has_kitchen));
  }
  // Raw field values as loaded, so an edit only sends what the user changed.
  listingFormSnapshot = listing ? new FormData(document.querySelector("#listingForm")) : null;
  showModal(document.querySelector("#listingFormModal"));
}

async function getLandlordListing(id) {
  const data = await api("/api/landlord/listings");
  return data.listings.find((listing) => listing.id === Number(id));
}

async function openLandlordMessages(listingId) {
  const body = document.querySelector("#listingModalBody");
  if (!body) return;
  body.innerHTML = `<div class="loading-state">Loading messages…</div>`;
  showModal(document.querySelector("#listingModal"));
  try {
    const data = await api(`/api/landlord/listings/${listingId}/messages`);
    if (!data.messages.length) {
      body.innerHTML = `<div class="empty-state"><h3>No messages yet</h3><p>Students have not contacted you about this listing.</p></div>`;
    } else {
      const groups = new Map();
      data.messages.forEach((message) => {
        if (!groups.has(message.student_id)) groups.set(message.student_id, []);
        groups.get(message.student_id).push(message);
      });
      body.innerHTML = [...groups.entries()].map(([studentId, messages]) => `
        <article class="reply-thread">
          <h3>Student #${studentId}</h3>
          ${messages.map((message) => `<div class="message-bubble ${message.sender_role === "landlord" ? "from-landlord" : "from-student"}"><strong>${message.sender_role === "landlord" ? "You" : "Student"}</strong><p>${escapeHtml(message.body)}</p></div>`).join("")}
          <form class="reply-form" data-listing-id="${listingId}" data-student-id="${studentId}">
            <label for="reply-${studentId}">Reply</label>
            <textarea id="reply-${studentId}" class="form-control" rows="3" required></textarea>
            <button class="btn btn-primary" type="submit">Send reply</button>
          </form>
        </article>`).join("");
    }
  } catch (error) {
    body.innerHTML = `<div class="error-state"><h3>Unable to load</h3><p>${escapeHtml(error.message)}</p></div>`;
  }
}

async function loadAdminListings() {
  const container = document.querySelector("#adminListings");
  const loadVersion = beginLoad("adminListings");
  loading(container);
  const status = document.querySelector("#adminStatusFilter")?.value || "";
  try {
    const data = await api(`/api/admin/listings${status ? `?status=${encodeURIComponent(status)}` : ""}`);
    if (!isCurrentLoad("adminListings", loadVersion)) return;
    adminListingsById = new Map(data.listings.map((listing) => [listing.id, listing]));
    if (!data.listings.length) {
      emptyState(container, "No listings found", "No listings match this status.");
      return;
    }
    container.innerHTML = data.listings.map((listing) => {
      let actions = "";
      if (listing.status === "pending") {
        actions += `<button class="btn btn-primary card-action" type="button" data-action="admin-transition" data-id="${listing.id}" data-transition="approve_provisionally">Approve provisionally</button>`;
        actions += `<button class="btn btn-success card-action" type="button" data-action="admin-transition" data-id="${listing.id}" data-transition="verify">Verify</button>`;
        actions += `<button class="btn btn-outline-danger card-action" type="button" data-action="admin-transition" data-id="${listing.id}" data-transition="reject">Reject</button>`;
      }
      if (listing.status === "provisional") {
        actions += `<button class="btn btn-success card-action" type="button" data-action="admin-transition" data-id="${listing.id}" data-transition="verify">Verify</button>`;
        actions += `<button class="btn btn-outline-danger card-action" type="button" data-action="admin-transition" data-id="${listing.id}" data-transition="reject">Reject</button>`;
      }
      if (["active", "verified"].includes(listing.status)) {
        actions += `<button class="btn btn-outline-danger card-action" type="button" data-action="admin-transition" data-id="${listing.id}" data-transition="deactivate">Deactivate</button>`;
      }
      if (listing.status === "inactive" && listing.deactivated_by === "admin") {
        actions += `<button class="btn btn-success card-action" type="button" data-action="admin-transition" data-id="${listing.id}" data-transition="restore">Restore</button>`;
      }
      actions += `<button class="btn btn-outline-primary card-action" type="button" data-action="admin-detail" data-id="${listing.id}">View details</button>`;
      return listingCard(listing, `<div class="card-actions">${actions}</div>`);
    }).join("");
  } catch (error) {
    if (isCurrentLoad("adminListings", loadVersion)) errorState(container, error);
  }
}

async function loadAdminReports() {
  const container = document.querySelector("#adminReports");
  const loadVersion = beginLoad("adminReports");
  loading(container);
  try {
    const data = await api("/api/admin/reports");
    if (!isCurrentLoad("adminReports", loadVersion)) return;
    if (!data.reports.length) {
      emptyState(container, "No reports", "There are no student reports to review.");
      return;
    }
    container.innerHTML = data.reports.map((report) => `
      <article class="report-card">
        <div>
          <strong>Listing #${report.listing_id}</strong>
          <p>${escapeHtml(report.reason)}</p>
        </div>
        <div class="report-meta">
          <span>Student #${report.student_id}</span>
          <time>${escapeHtml(report.created_at)}</time>
          <button class="btn btn-sm btn-outline-primary mt-2" type="button" data-action="go-to-listing" data-id="${Number(report.listing_id)}">Go to listing</button>
        </div>
      </article>`).join("");
  } catch (error) {
    if (isCurrentLoad("adminReports", loadVersion)) errorState(container, error);
  }
}

async function adminTransition(id, action) {
  const config = {
    approve_provisionally: {
      title: "Approve provisionally",
      message: "Add the administrator feedback required for provisional approval.",
      reasonLabel: "Feedback",
      reasonRequired: true,
      confirmLabel: "Approve provisionally",
    },
    reject: {
      title: "Reject listing",
      message: "Provide a reason so the landlord understands why this listing was rejected.",
      reasonLabel: "Rejection reason",
      reasonRequired: true,
      confirmLabel: "Reject listing",
      danger: true,
    },
    deactivate: {
      title: "Deactivate listing",
      message: "Optionally provide a reason for deactivating this listing.",
      reasonLabel: "Deactivation reason (optional)",
      confirmLabel: "Deactivate",
      danger: true,
    },
  }[action];

  const execute = async (reason) => {
    await api(`/api/listings/${id}/transition`, {
      method: "POST",
      body: JSON.stringify(action === "approve_provisionally"
        ? { action, feedback: reason }
        : action === "reject"
          ? { action, reason }
          : action === "deactivate"
            ? { action, reason: reason || null }
            : { action }),
    });
    showToast("Listing updated", "The listing status has changed.");
    await loadAdminListings();
  };

  if (config) {
    await requestAction(config, execute);
    return;
  }
  await execute(null);
}

document.addEventListener("click", async (event) => {
  const button = event.target instanceof Element ? event.target.closest("[data-action]") : null;
  if (!button) return;
  const action = button.dataset.action;
  const id = Number(button.dataset.id);
  if (button.disabled) return;

  await withBusy(button, async () => {
    if (action === "detail") {
      const data = await api(`/api/student/listings/${id}`);
      openListingModal(data.listing);
    }
    if (action === "message") {
      await openStudentMessage(id);
    }
    if (action === "report") {
      openStudentReport(id);
    }
    if (action === "edit") {
      const listing = landlordListingsById.get(id) || await getLandlordListing(id);
      if (listing) openListingForm(listing);
      else throw new Error("This listing could not be found. Refresh and try again.");
    }
    if (action === "delete") {
      await requestAction({
        title: "Delete listing?",
        message: "This permanently removes the listing, its messages, and its reports.",
        confirmLabel: "Delete listing",
        danger: true,
      }, async () => {
        await api(`/api/landlord/listings/${id}`, { method: "DELETE" });
        showToast("Listing deleted", "The listing was removed.");
        await loadLandlordListings();
      });
    }
    if (action === "messages") {
      await openLandlordMessages(id);
    }
    if (action === "transition") {
      const transition = button.dataset.transition;
      if (transition === "deactivate") {
        await requestAction({
          title: "Deactivate listing?",
          message: "Students will no longer see this listing while it is inactive.",
          reasonLabel: "Deactivation reason (optional)",
          confirmLabel: "Deactivate",
          danger: true,
        }, async (reason) => {
          await api(`/api/listings/${id}/transition`, {
            method: "POST",
            body: JSON.stringify({ action: transition, ...(reason ? { reason } : {}) }),
          });
          showToast("Listing updated", "The listing status has changed.");
          await loadLandlordListings();
        });
        return;
      }
      await api(`/api/listings/${id}/transition`, {
        method: "POST",
        body: JSON.stringify({ action: transition }),
      });
      showToast("Listing updated", "The listing status has changed.");
      await loadLandlordListings();
    }
    if (action === "admin-transition") {
      await adminTransition(id, button.dataset.transition);
    }
    if (action === "admin-detail") {
      const listing = adminListingsById.get(id);
      if (listing) openListingModal(listing);
      else throw new Error("This listing could not be found. Refresh and try again.");
    }
    if (action === "go-to-listing") {
      let card = document.querySelector(`#listing-${id}`);
      if (!card) {
        // The status filter (or a stale grid) can hide it: show every listing.
        document.querySelector("#adminStatusFilter").value = "";
        await loadAdminListings();
        card = document.querySelector(`#listing-${id}`);
      }
      if (!card) throw new Error("This listing could not be found. Refresh and try again.");
      card.scrollIntoView({ block: "center" });
      card.tabIndex = -1;
      card.focus({ preventScroll: true });
      card.classList.remove("is-highlighted");
      void card.offsetWidth; // restart the highlight animation on repeat clicks
      card.classList.add("is-highlighted");
    }
  }).catch((error) => {
    showToast("Action failed", error.message || "Please try again.", "danger");
  });
});

document.addEventListener("submit", async (event) => {
  const form = event.target;
  const isDashboardForm = form instanceof HTMLFormElement && (
    ["studentFilters", "studentMessageForm", "studentReportForm", "listingForm", "actionForm"].includes(form.id)
    || form.classList.contains("reply-form")
  );
  if (!isDashboardForm) return;
  event.preventDefault();
  if (pendingForms.has(form)) return;
  pendingForms.add(form);
  const submitButton = form.querySelector('button[type="submit"], button:not([type])');
  setBusy(submitButton, true);

  try {
    if (form.id === "studentFilters") {
      await loadStudentListings();
    } else if (form.id === "actionForm") {
      if (!activeAction) return;
      const reason = form.querySelector("#actionReason").value.trim();
      if (activeAction.reasonRequired && !reason) {
        const error = document.querySelector("#actionModalError");
        error.textContent = "This field is required.";
        error.hidden = false;
        return;
      }
      const action = activeAction;
      try {
        await action.execute(reason);
        finishAction(true);
      } catch (error) {
        const message = document.querySelector("#actionModalError");
        message.textContent = error.message || "The action failed. Please try again.";
        message.hidden = false;
      }
    } else if (form.id === "studentMessageForm") {
      const listingId = Number(form.dataset.listingId);
      const body = form.querySelector("#messageBody").value.trim();
      if (!body) throw new Error("Enter a message before sending.");
      await api("/api/student/messages", {
        method: "POST",
        body: JSON.stringify({ listing_id: listingId, body }),
      });
      await hideModal(document.querySelector("#listingModal"));
      showToast("Message sent", "The landlord can now reply to you.");
      await loadStudentMessages();
    } else if (form.id === "studentReportForm") {
      const listingId = Number(form.dataset.listingId);
      const reason = form.querySelector("#reportReason").value.trim();
      if (!reason) throw new Error("Enter a reason before submitting the report.");
      await api(`/api/student/listings/${listingId}/report`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      });
      await hideModal(document.querySelector("#listingModal"));
      showToast("Report submitted", "An administrator will review it.");
    } else if (form.id === "listingForm") {
      const id = form.querySelector("#listingId").value;
      const payload = {
        title: form.querySelector("#listingTitle").value.trim(),
        area: form.querySelector("#listingArea").value,
        price: Number(form.querySelector("#listingPrice").value),
        amenities: form.querySelector("#listingAmenities").value.trim(),
        contact_phone: form.querySelector("#listingPhone").value.trim(),
        contact_email: form.querySelector("#listingEmail").value.trim(),
        photos: form.querySelector("#listingPhotos").value.trim(),
        bedrooms: Number(form.querySelector("#listingBedrooms").value),
        bathrooms: Number(form.querySelector("#listingBathrooms").value),
        has_kitchen: form.querySelector("#listingKitchen").value === "true",
        description: form.querySelector("#listingDescription").value.trim(),
      };
      if (id && listingFormSnapshot) {
        // Untouched fields stay out of the PATCH: re-sending them (trimmed)
        // can look like a significant edit and send the listing back to review.
        const current = new FormData(form);
        for (const key of Object.keys(payload)) {
          if (current.get(key) === listingFormSnapshot.get(key)) delete payload[key];
        }
        if (!Object.keys(payload).length) {
          await hideModal(document.querySelector("#listingFormModal"));
          showToast("No changes", "There was nothing to save.");
          return;
        }
      }
      await api(id ? `/api/landlord/listings/${id}` : "/api/landlord/listings", {
        method: id ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
      await hideModal(document.querySelector("#listingFormModal"));
      showToast(id ? "Listing updated" : "Listing created", id ? "Your changes were saved." : "Your listing is pending review.");
      await loadLandlordListings();
    } else if (form.classList.contains("reply-form")) {
      const listingId = Number(form.dataset.listingId);
      const studentId = Number(form.dataset.studentId);
      const body = form.querySelector("textarea").value.trim();
      if (!body) throw new Error("Enter a reply before sending.");
      await api(`/api/landlord/listings/${listingId}/messages`, {
        method: "POST",
        body: JSON.stringify({ student_id: studentId, body }),
      });
      showToast("Reply sent", "The student can view your reply.");
      await openLandlordMessages(listingId);
    }
  } catch (error) {
    showToast("Could not complete the request", error.message || "Please try again.", "danger");
  } finally {
    pendingForms.delete(form);
    setBusy(submitButton, false);
  }
});

document.querySelector("#clearStudentFilters")?.addEventListener("click", () => {
  document.querySelector("#studentFilters").reset();
  loadStudentListings();
});
document.querySelector("#refreshStudentMessages")?.addEventListener("click", loadStudentMessages);
document.querySelector("#openListingForm")?.addEventListener("click", () => openListingForm());
document.querySelector("#adminStatusFilter")?.addEventListener("change", loadAdminListings);

document.addEventListener("click", (event) => {
  const cancel = event.target instanceof Element ? event.target.closest("[data-action-cancel]") : null;
  if (cancel) {
    finishAction(false);
    return;
  }
  const toastDismiss = event.target instanceof Element ? event.target.closest('[data-bs-dismiss="toast"]') : null;
  if (toastDismiss && !window.bootstrap?.Toast) {
    toastDismiss.closest(".toast")?.classList.remove("show");
  }
  const dismiss = event.target instanceof Element ? event.target.closest('[data-bs-dismiss="modal"]') : null;
  if (dismiss && !window.bootstrap?.Modal) hideModal(dismiss.closest(".modal"));
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !window.bootstrap?.Modal) {
    if (activeAction) finishAction(false);
    else hideModal(document.querySelector(".modal.show"));
  }
});

document.querySelector("#actionModal")?.addEventListener("hidden.bs.modal", () => finishAction(false, false));

document.addEventListener("error", (event) => {
  const image = event.target;
  if (!(image instanceof HTMLImageElement)) return;
  const fallback = document.createElement("div");
  fallback.className = image.closest(".listing-gallery") ? "listing-gallery-placeholder" : "listing-photo-placeholder";
  fallback.textContent = "Photo unavailable";
  image.replaceWith(fallback);
}, true);

if (role === "student") {
  loadStudentListings();
  loadStudentMessages();
}
if (role === "landlord") {
  loadLandlordListings();
}
if (role === "admin") {
  loadAdminListings();
  loadAdminReports();
}
