import React, { useCallback, useEffect, useState } from 'react';
import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import {
  Alert,
  Button,
  CircularProgress,
  Container,
  FormControl,
  InputLabel,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography
} from '@mui/material';
import { api, errorMessage } from '../api';
import { useAuth } from '../AuthContext';

// Aranjeaza folderele pe niveluri (parinte -> copii) pentru afisare.
function flatten(folders, parentId = null, depth = 0) {
  return folders
    .filter((folder) => folder.parentId === parentId)
    .flatMap((folder) => [{ ...folder, depth }, ...flatten(folders, folder.id, depth + 1)]);
}

const Folders = () => {
  const { isAdmin } = useAuth();
  const [folders, setFolders] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');

  const load = useCallback(async () => {
    try {
      const response = await api.get('/folders');
      setFolders(response.data.data);
      setError('');
    } catch (requestError) {
      setError(errorMessage(requestError, 'Nu s-au putut încărca folderele.'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const run = async (action, fallback) => {
    setError('');
    try {
      await action();
      await load();
    } catch (requestError) {
      setError(errorMessage(requestError, fallback));
    }
  };

  const create = (event) => {
    event.preventDefault();
    return run(async () => {
      await api.post('/folders', { name, parentId: parentId === '' ? null : parentId });
      setName('');
    }, 'Nu s-a putut crea folderul.');
  };

  const rename = (folder) => {
    const next = window.prompt('Nume nou pentru folder:', folder.name);
    if (next && next.trim() && next.trim() !== folder.name) {
      return run(() => api.put(`/folders/${folder.id}`, { name: next.trim() }), 'Nu s-a putut redenumi folderul.');
    }
    return undefined;
  };

  const remove = (folder) => {
    if (!window.confirm(`Ștergi folderul „${folder.name}”?`)) return undefined;
    return run(() => api.delete(`/folders/${folder.id}`), 'Nu s-a putut șterge folderul.');
  };

  return (
    <Container maxWidth="md" sx={{ py: 5 }}>
      <Typography variant="h4" component="h1" gutterBottom>Foldere</Typography>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} component="form" onSubmit={create} sx={{ mb: 3 }}>
        <TextField required size="small" fullWidth label="Nume folder nou" value={name} onChange={(event) => setName(event.target.value)} />
        <FormControl size="small" sx={{ minWidth: 220 }}>
          <InputLabel id="parent-label">În interiorul</InputLabel>
          <Select labelId="parent-label" label="În interiorul" value={parentId} onChange={(event) => setParentId(event.target.value)}>
            <MenuItem value="">(rădăcină)</MenuItem>
            {folders.map((folder) => <MenuItem key={folder.id} value={folder.id}>{folder.name}</MenuItem>)}
          </Select>
        </FormControl>
        <Button type="submit" variant="contained" startIcon={<AddOutlinedIcon />}>Adaugă</Button>
      </Stack>

      {isLoading ? (
        <CircularProgress aria-label="Se încarcă folderele" />
      ) : (
        <Paper variant="outlined">
          <List>
            {flatten(folders).map((folder) => (
              <ListItem
                key={folder.id}
                sx={{ pl: 2 + folder.depth * 3 }}
                secondaryAction={isAdmin && (
                  <Stack direction="row" spacing={1}>
                    <Button size="small" startIcon={<EditOutlinedIcon />} onClick={() => rename(folder)}>Redenumește</Button>
                    <Button size="small" color="error" startIcon={<DeleteOutlinedIcon />} onClick={() => remove(folder)}>Șterge</Button>
                  </Stack>
                )}
              >
                <ListItemText primary={folder.name} />
              </ListItem>
            ))}
            {folders.length === 0 && <ListItem><ListItemText primary="Nu există foldere." /></ListItem>}
          </List>
        </Paper>
      )}
    </Container>
  );
};

export default Folders;
