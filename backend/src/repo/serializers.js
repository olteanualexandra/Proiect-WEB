function serializeUser(user) {
  return {
    id: user.id,
    email: user.email,
    nume: user.nume,
    prenume: user.prenume,
    role: user.role
  };
}

function serializeOwner(owner) {
  if (!owner) return null;
  return { id: owner.id, nume: owner.nume, prenume: owner.prenume };
}

function serializeVersion(version) {
  return {
    id: version.id,
    versionNo: version.versionNo,
    fileName: version.fileName,
    mimeType: version.mimeType,
    size: version.size,
    checksum: version.checksum,
    note: version.note,
    scanStatus: version.scanStatus,
    scanAttempts: version.scanAttempts,
    createdById: version.createdById,
    createdBy: version.createdBy ? serializeOwner(version.createdBy) : undefined,
    createdAt: version.createdAt
  };
}

function serializeDocument(document, permissions) {
  const data = {
    id: document.id,
    title: document.title,
    description: document.description,
    tags: document.tags ? document.tags.split(',') : [],
    status: document.status,
    visibility: document.visibility,
    folderId: document.folderId,
    ownerId: document.ownerId,
    owner: serializeOwner(document.owner),
    currentVersionNo: document.currentVersionNo,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt
  };
  if (permissions) {
    data.permissions = {
      canEdit: permissions.canEdit,
      canManage: permissions.canManage,
      allowedTransitions: permissions.allowedTransitions
    };
  }
  return data;
}

module.exports = { serializeUser, serializeOwner, serializeVersion, serializeDocument };
