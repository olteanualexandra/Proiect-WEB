import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import ShareOutlinedIcon from '@mui/icons-material/ShareOutlined';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import {
  Alert,
  Button,
  CircularProgress,
  Container,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography
} from '@mui/material';
import { api, errorMessage } from '../api';
import {
  TRANSITION_LABELS,
  VISIBILITY_LABELS,
  formatDate,
  formatSize,
  fullName,
  readTextFile
} from '../format';
import { ScanChip, StatusChip } from '../components/StatusChip';
import SharesDialog from '../components/SharesDialog';

const DocumentDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [document, setDocument] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [note, setNote] = useState('');
  const [sharesOpen, setSharesOpen] = useState(false);
  const [title, setTitle] = useState('');

  const load = useCallback(async (signal) => {
    try {
      const response = await api.get(`/documents/${id}`, { signal });
      setDocument(response.data);
      setTitle(response.data.title);
      setError('');
    } catch (requestError) {
      if (requestError.code !== 'ERR_CANCELED') {
        setDocument(null);
        setError(errorMessage(requestError, 'Nu s-a putut încărca documentul.'));
      }
    } finally {
      if (!signal?.aborted) setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  // Starea afisata vine doar din raspunsurile serverului (fara actualizari optimiste).
  const run = async (action, fallback) => {
    setIsBusy(true);
    setError('');
    try {
      const response = await action();
      if (response?.data?.id) {
        setDocument(response.data);
        setTitle(response.data.title);
      }
    } catch (requestError) {
      setError(errorMessage(requestError, fallback));
    } finally {
      setIsBusy(false);
    }
  };

  const transition = (to) => run(() => api.post(`/documents/${id}/transition`, { to }), 'Tranziția a eșuat.');

  const saveTitle = (event) => {
    event.preventDefault();
    return run(() => api.put(`/documents/${id}`, { title }), 'Nu s-a putut salva titlul.');
  };

  const uploadVersion = async (event) => {
    const chosen = event.target.files?.[0];
    event.target.value = '';
    if (!chosen) return;
    try {
      const file = await readTextFile(chosen);
      await run(() => api.post(`/documents/${id}/versions`, { ...file, note: note || undefined }), 'Nu s-a putut încărca versiunea.');
      setNote('');
    } catch (fileError) {
      setError(fileError.message);
    }
  };

  const rescan = (versionNo) => run(
    () => api.post(`/documents/${id}/versions/${versionNo}/scan`),
    'Scanarea a eșuat.'
  );

  const remove = async () => {
    if (!window.confirm('Ștergi definitiv documentul și toate versiunile lui?')) return;
    setIsBusy(true);
    try {
      await api.delete(`/documents/${id}`);
      navigate('/documents');
    } catch (requestError) {
      setError(errorMessage(requestError, 'Nu s-a putut șterge documentul.'));
      setIsBusy(false);
    }
  };

  if (isLoading) {
    return <Container maxWidth="md" sx={{ py: 5 }}><CircularProgress aria-label="Se încarcă documentul" /></Container>;
  }

  if (!document) {
    return (
      <Container maxWidth="md" sx={{ py: 5 }}>
        <Alert severity="error" sx={{ mb: 2 }}>{error || 'Documentul nu a fost găsit.'}</Alert>
        <Button component={Link} to="/documents">Înapoi la documente</Button>
      </Container>
    );
  }

  const { permissions } = document;
  const isDraft = document.status === 'draft';

  return (
    <Container maxWidth="lg" sx={{ py: 5 }}>
      <Stack spacing={3}>
        <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
          <Typography variant="h4" component="h1">{document.title}</Typography>
          <StatusChip status={document.status} />
        </Stack>

        {error && <Alert severity="error" role="alert">{error}</Alert>}

        <Typography color="text.secondary">
          Proprietar: {fullName(document.owner)} · {VISIBILITY_LABELS[document.visibility]} · Modificat {formatDate(document.updatedAt)}
        </Typography>
        {document.description && <Typography>{document.description}</Typography>}
        {document.tags.length > 0 && <Typography variant="body2">Etichete: {document.tags.join(', ')}</Typography>}

        <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
          {permissions.allowedTransitions.map((to) => (
            <Button key={to} variant="contained" disabled={isBusy} onClick={() => transition(to)}>
              {TRANSITION_LABELS[to]}
            </Button>
          ))}
          {permissions.canManage && (
            <Button startIcon={<ShareOutlinedIcon />} onClick={() => setSharesOpen(true)}>Partajare</Button>
          )}
          {permissions.canManage && (
            <Button color="error" startIcon={<DeleteOutlinedIcon />} disabled={isBusy} onClick={remove}>Șterge</Button>
          )}
        </Stack>

        {permissions.canEdit && isDraft && (
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} component="form" onSubmit={saveTitle}>
            <TextField size="small" fullWidth label="Titlu" value={title} onChange={(event) => setTitle(event.target.value)} />
            <Button type="submit" variant="outlined" disabled={isBusy || title.trim() === '' || title === document.title}>
              Salvează titlul
            </Button>
          </Stack>
        )}

        <Typography variant="h6" component="h2">Versiuni</Typography>
        <TableContainer component={Paper} variant="outlined">
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Nr.</TableCell>
                <TableCell>Fișier</TableCell>
                <TableCell>Dimensiune</TableCell>
                <TableCell>Încărcat de</TableCell>
                <TableCell>Scanare</TableCell>
                <TableCell align="right">Acțiuni</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {document.versions.map((version) => (
                <TableRow key={version.id}>
                  <TableCell>v{version.versionNo}</TableCell>
                  <TableCell>
                    {version.fileName}
                    {version.note && <Typography variant="caption" display="block" color="text.secondary">{version.note}</Typography>}
                  </TableCell>
                  <TableCell>{formatSize(version.size)}</TableCell>
                  <TableCell>{fullName(version.createdBy)}<br /><Typography variant="caption">{formatDate(version.createdAt)}</Typography></TableCell>
                  <TableCell><ScanChip status={version.scanStatus} /></TableCell>
                  <TableCell align="right">
                    {version.scanStatus === 'clean' ? (
                      <Button
                        size="small"
                        component="a"
                        href={`/api/documents/${document.id}/versions/${version.versionNo}/download`}
                        startIcon={<DownloadOutlinedIcon />}
                      >
                        Descarcă
                      </Button>
                    ) : (
                      <Typography variant="caption" color="text.secondary">Indisponibil</Typography>
                    )}
                    {permissions.canEdit && version.scanStatus !== 'clean' && version.scanStatus !== 'infected' && (
                      <Button size="small" disabled={isBusy} onClick={() => rescan(version.versionNo)}>Rescanează</Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>

        {permissions.canEdit && isDraft && (
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ alignItems: 'center' }}>
            <TextField size="small" fullWidth label="Notă pentru versiunea nouă (opțional)" value={note} onChange={(event) => setNote(event.target.value)} />
            <Button component="label" variant="outlined" startIcon={<UploadFileOutlinedIcon />} disabled={isBusy} sx={{ whiteSpace: 'nowrap' }}>
              Încarcă versiune nouă
              <input hidden type="file" accept="text/*,.txt,.md,.csv,.json" onChange={uploadVersion} aria-label="Fișier versiune nouă" />
            </Button>
          </Stack>
        )}
        {!isDraft && permissions.canEdit && (
          <Alert severity="info">Metadatele și versiunile se pot modifica doar cât timp documentul este în starea „Ciornă”.</Alert>
        )}

        <Button component={Link} to="/documents" sx={{ alignSelf: 'flex-start' }}>Înapoi la documente</Button>
      </Stack>

      {permissions.canManage && (
        <SharesDialog
          open={sharesOpen}
          document={document}
          onClose={() => setSharesOpen(false)}
          onSaved={() => { setSharesOpen(false); load(); }}
        />
      )}
    </Container>
  );
};

export default DocumentDetail;
