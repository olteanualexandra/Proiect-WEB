import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import {
  Alert,
  Button,
  CircularProgress,
  Container,
  FormControl,
  InputLabel,
  MenuItem,
  Pagination,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  TextField,
  Typography
} from '@mui/material';
import { api, errorMessage } from '../api';
import { STATUS_LABELS, VISIBILITY_LABELS, formatDate, fullName } from '../format';
import { StatusChip } from '../components/StatusChip';

const LIMIT = 10;

const Documents = () => {
  const navigate = useNavigate();
  // Filtrele sunt in URL: lista poate fi partajata/reincarcata si butonul Inapoi functioneaza.
  const [searchParams, setSearchParams] = useSearchParams();
  const page = Number(searchParams.get('page') || 1);
  const q = searchParams.get('q') || '';
  const status = searchParams.get('status') || '';
  const folderId = searchParams.get('folderId') || '';
  const sortBy = searchParams.get('sortBy') || 'updatedAt';
  const sortOrder = searchParams.get('sortOrder') || 'DESC';

  const [searchText, setSearchText] = useState(q);
  const [folders, setFolders] = useState([]);
  const [result, setResult] = useState({ data: [], pagination: { total: 0, totalPages: 0 } });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const update = useCallback((changes) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (value === '' || value === undefined) next.delete(key);
      else next.set(key, String(value));
    }
    if (!('page' in changes)) next.delete('page');
    setSearchParams(next);
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const loadFolders = async () => {
      try {
        const response = await api.get('/folders');
        setFolders(response.data.data);
      } catch {
        setFolders([]);
      }
    };
    loadFolders();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      setIsLoading(true);
      setError('');
      try {
        const response = await api.get('/documents', {
          signal: controller.signal,
          params: { page, limit: LIMIT, q: q || undefined, status: status || undefined, folderId: folderId || undefined, sortBy, sortOrder }
        });
        setResult(response.data);
      } catch (requestError) {
        if (requestError.code !== 'ERR_CANCELED') {
          setError(errorMessage(requestError, 'Nu s-a putut încărca lista de documente.'));
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    };
    load();
    return () => controller.abort();
  }, [page, q, status, folderId, sortBy, sortOrder]);

  const toggleSort = (field) => {
    if (sortBy === field) update({ sortOrder: sortOrder === 'ASC' ? 'DESC' : 'ASC' });
    else update({ sortBy: field, sortOrder: 'ASC' });
  };

  const submitSearch = (event) => {
    event.preventDefault();
    update({ q: searchText.trim() });
  };

  return (
    <Container maxWidth="lg" sx={{ py: 5 }}>
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 3, flexWrap: 'wrap', gap: 1 }}>
        <Typography variant="h4" component="h1">Documente</Typography>
        <Stack direction="row" spacing={1}>
          <Button
            component="a"
            href="/api/export/documents?format=csv"
            startIcon={<FileDownloadOutlinedIcon />}
          >
            Export CSV
          </Button>
          <Button variant="contained" startIcon={<AddOutlinedIcon />} onClick={() => navigate('/documents/new')}>
            Document nou
          </Button>
        </Stack>
      </Stack>

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mb: 3 }} component="form" onSubmit={submitSearch} role="search">
        <TextField
          size="small"
          fullWidth
          label="Caută în titlu, descriere, etichete și conținut"
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
        />
        <FormControl size="small" sx={{ minWidth: 180 }}>
          <InputLabel id="status-filter">Stare</InputLabel>
          <Select labelId="status-filter" label="Stare" value={status} onChange={(event) => update({ status: event.target.value })}>
            <MenuItem value="">Toate</MenuItem>
            {Object.entries(STATUS_LABELS).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
          </Select>
        </FormControl>
        <FormControl size="small" sx={{ minWidth: 200 }}>
          <InputLabel id="folder-filter">Folder</InputLabel>
          <Select labelId="folder-filter" label="Folder" value={folderId} onChange={(event) => update({ folderId: event.target.value })}>
            <MenuItem value="">Toate</MenuItem>
            <MenuItem value="none">Fără folder</MenuItem>
            {folders.map((folder) => <MenuItem key={folder.id} value={String(folder.id)}>{folder.name}</MenuItem>)}
          </Select>
        </FormControl>
        <Button type="submit" variant="outlined">Caută</Button>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {isLoading ? (
        <CircularProgress aria-label="Se încarcă documentele" />
      ) : (
        <>
          <TableContainer component={Paper} variant="outlined">
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell sortDirection={sortBy === 'title' ? sortOrder.toLowerCase() : false}>
                    <TableSortLabel active={sortBy === 'title'} direction={sortOrder.toLowerCase()} onClick={() => toggleSort('title')}>
                      Titlu
                    </TableSortLabel>
                  </TableCell>
                  <TableCell sortDirection={sortBy === 'status' ? sortOrder.toLowerCase() : false}>
                    <TableSortLabel active={sortBy === 'status'} direction={sortOrder.toLowerCase()} onClick={() => toggleSort('status')}>
                      Stare
                    </TableSortLabel>
                  </TableCell>
                  <TableCell>Proprietar</TableCell>
                  <TableCell>Vizibilitate</TableCell>
                  <TableCell>Versiune</TableCell>
                  <TableCell sortDirection={sortBy === 'updatedAt' ? sortOrder.toLowerCase() : false}>
                    <TableSortLabel active={sortBy === 'updatedAt'} direction={sortOrder.toLowerCase()} onClick={() => toggleSort('updatedAt')}>
                      Modificat
                    </TableSortLabel>
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {result.data.map((document) => (
                  <TableRow key={document.id} hover>
                    <TableCell>
                      <Link to={`/documents/${document.id}`}>{document.title}</Link>
                    </TableCell>
                    <TableCell><StatusChip status={document.status} /></TableCell>
                    <TableCell>{fullName(document.owner)}</TableCell>
                    <TableCell>{VISIBILITY_LABELS[document.visibility]}</TableCell>
                    <TableCell>v{document.currentVersionNo}</TableCell>
                    <TableCell>{formatDate(document.updatedAt)}</TableCell>
                  </TableRow>
                ))}
                {result.data.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} align="center">Nu există documente pentru filtrele alese.</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
          <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mt: 2 }}>
            <Typography variant="body2" color="text.secondary">{result.pagination.total} documente</Typography>
            {result.pagination.totalPages > 1 && (
              <Pagination
                count={result.pagination.totalPages}
                page={page}
                onChange={(_event, value) => update({ page: value })}
              />
            )}
          </Stack>
        </>
      )}
    </Container>
  );
};

export default Documents;
