import React, { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Typography
} from '@mui/material';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import { api, errorMessage } from '../api';
import { fullName } from '../format';

const SharesDialog = ({ open, document, onClose, onSaved }) => {
  const [members, setMembers] = useState([]);
  const [shares, setShares] = useState([]);
  const [newUserId, setNewUserId] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setShares((document.shares || []).map(({ userId, permission }) => ({ userId, permission })));
    setNewUserId('');
    setError('');
    const loadMembers = async () => {
      try {
        const response = await api.get('/members');
        setMembers(response.data.data);
      } catch (requestError) {
        setError(errorMessage(requestError, 'Nu s-au putut încărca membrii.'));
      }
    };
    loadMembers();
  }, [open, document]);

  const memberName = (userId) => fullName(members.find((member) => member.id === userId));
  const available = members.filter((member) => member.id !== document.ownerId
    && !shares.some((share) => share.userId === member.id));

  const save = async () => {
    setIsSaving(true);
    setError('');
    try {
      await api.put(`/documents/${document.id}/shares`, { shares });
      onSaved();
    } catch (requestError) {
      setError(errorMessage(requestError, 'Nu s-au putut salva partajările.'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Partajare în organizație</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          {shares.length === 0 && <Typography color="text.secondary">Documentul nu este partajat cu nimeni.</Typography>}
          {shares.map((share) => (
            <Stack key={share.userId} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Typography sx={{ flexGrow: 1 }}>{memberName(share.userId)}</Typography>
              <Select
                size="small"
                value={share.permission}
                inputProps={{ 'aria-label': `Permisiune ${memberName(share.userId)}` }}
                onChange={(event) => setShares((current) => current.map((item) => (
                  item.userId === share.userId ? { ...item, permission: event.target.value } : item
                )))}
              >
                <MenuItem value="read">Citire</MenuItem>
                <MenuItem value="edit">Editare</MenuItem>
              </Select>
              <IconButton
                aria-label={`Elimină ${memberName(share.userId)}`}
                onClick={() => setShares((current) => current.filter((item) => item.userId !== share.userId))}
              >
                <DeleteOutlinedIcon />
              </IconButton>
            </Stack>
          ))}
          <Stack direction="row" spacing={1}>
            <FormControl fullWidth size="small">
              <InputLabel id="share-user-label">Adaugă membru</InputLabel>
              <Select
                labelId="share-user-label"
                label="Adaugă membru"
                value={newUserId}
                onChange={(event) => setNewUserId(event.target.value)}
              >
                {available.map((member) => (
                  <MenuItem key={member.id} value={member.id}>{fullName(member)} ({member.email})</MenuItem>
                ))}
              </Select>
            </FormControl>
            <Button
              variant="outlined"
              disabled={newUserId === ''}
              onClick={() => {
                setShares((current) => [...current, { userId: newUserId, permission: 'read' }]);
                setNewUserId('');
              }}
            >
              Adaugă
            </Button>
          </Stack>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Anulează</Button>
        <Button variant="contained" onClick={save} disabled={isSaving}>
          {isSaving ? 'Se salvează…' : 'Salvează'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default SharesDialog;
