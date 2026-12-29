import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import CancelOutlinedIcon from '@mui/icons-material/CancelOutlined';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import {
  Alert,
  Button,
  Container,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography
} from '@mui/material';
import { api, errorMessage } from '../api';
import { VISIBILITY_LABELS, formatSize, readTextFile } from '../format';

const DocumentForm = () => {
  const navigate = useNavigate();
  const [form, setForm] = useState({ title: '', description: '', tags: '', visibility: 'private', folderId: '' });
  const [file, setFile] = useState(null);
  const [folders, setFolders] = useState([]);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const loadFolders = async () => {
      try {
        const response = await api.get('/folders');
        setFolders(response.data.data);
      } catch (requestError) {
        setError(errorMessage(requestError, 'Nu s-au putut încărca folderele.'));
      }
    };
    loadFolders();
  }, []);

  const chooseFile = async (event) => {
    const chosen = event.target.files?.[0];
    if (!chosen) return;
    try {
      setFile(await readTextFile(chosen));
      setError('');
    } catch (fileError) {
      setFile(null);
      setError(fileError.message);
    }
  };

  const save = async (event) => {
    event.preventDefault();
    if (!file) {
      setError('Alege un fișier text pentru prima versiune.');
      return;
    }
    setIsSaving(true);
    setError('');
    try {
      const response = await api.post('/documents', {
        title: form.title,
        description: form.description || undefined,
        tags: form.tags.split(',').map((tag) => tag.trim()).filter(Boolean),
        visibility: form.visibility,
        folderId: form.folderId === '' ? undefined : form.folderId,
        file
      });
      // Navigam la detaliu abia dupa confirmarea serverului.
      navigate(`/documents/${response.data.id}`);
    } catch (requestError) {
      // Datele din formular raman neschimbate dupa eroare.
      setError(errorMessage(requestError, 'Nu s-a putut crea documentul.'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Container maxWidth="md" sx={{ py: 5 }}>
      <Stack spacing={3} component="form" onSubmit={save}>
        <Typography variant="h4" component="h1">Document nou</Typography>
        {error && <Alert severity="error" role="alert">{error}</Alert>}
        <TextField required label="Titlu" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
        <TextField
          multiline
          minRows={2}
          label="Descriere"
          value={form.description}
          onChange={(event) => setForm({ ...form, description: event.target.value })}
        />
        <TextField
          label="Etichete"
          helperText="Separate prin virgulă, de exemplu: contract, 2026"
          value={form.tags}
          onChange={(event) => setForm({ ...form, tags: event.target.value })}
        />
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
          <FormControl fullWidth>
            <InputLabel id="visibility-label">Vizibilitate</InputLabel>
            <Select
              labelId="visibility-label"
              label="Vizibilitate"
              value={form.visibility}
              onChange={(event) => setForm({ ...form, visibility: event.target.value })}
            >
              {Object.entries(VISIBILITY_LABELS).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
            </Select>
          </FormControl>
          <FormControl fullWidth>
            <InputLabel id="folder-label">Folder</InputLabel>
            <Select
              labelId="folder-label"
              label="Folder"
              value={form.folderId}
              onChange={(event) => setForm({ ...form, folderId: event.target.value })}
            >
              <MenuItem value="">Fără folder</MenuItem>
              {folders.map((folder) => <MenuItem key={folder.id} value={folder.id}>{folder.name}</MenuItem>)}
            </Select>
          </FormControl>
        </Stack>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
          <Button component="label" variant="outlined" startIcon={<UploadFileOutlinedIcon />}>
            Alege fișier text
            <input hidden type="file" accept="text/*,.txt,.md,.csv,.json" onChange={chooseFile} aria-label="Fișier" />
          </Button>
          <Typography color="text.secondary">
            {file ? `${file.fileName} (${formatSize(new Blob([file.content]).size)})` : 'Niciun fișier ales'}
          </Typography>
        </Stack>
        <Stack direction="row" spacing={2} sx={{ justifyContent: 'flex-end' }}>
          <Button component={Link} to="/documents" color="inherit" startIcon={<CancelOutlinedIcon />}>Anulează</Button>
          <Button type="submit" variant="contained" startIcon={<SaveOutlinedIcon />} disabled={isSaving}>
            {isSaving ? 'Se creează…' : 'Creează'}
          </Button>
        </Stack>
      </Stack>
    </Container>
  );
};

export default DocumentForm;
