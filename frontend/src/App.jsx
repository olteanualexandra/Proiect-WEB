import React from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import BusinessCenterOutlinedIcon from '@mui/icons-material/BusinessCenterOutlined';
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined';
import GroupOutlinedIcon from '@mui/icons-material/GroupOutlined';
import LogoutOutlinedIcon from '@mui/icons-material/LogoutOutlined';
import {
  AppBar,
  Button,
  CircularProgress,
  Container,
  CssBaseline,
  Toolbar,
  Typography
} from '@mui/material';
import { useAuth } from './AuthContext';
import Login from './pages/Login';
import Documents from './pages/Documents';
import DocumentForm from './pages/DocumentForm';
import DocumentDetail from './pages/DocumentDetail';
import Folders from './pages/Folders';
import Members from './pages/Members';
import NotFound from './pages/NotFound';

// Ruta protejata doar ghideaza interfata; adevarata autorizare este facuta pe server.
const Protected = ({ children }) => {
  const { user, isLoading } = useAuth();
  if (isLoading) {
    return <Container sx={{ py: 5 }}><CircularProgress aria-label="Se încarcă sesiunea" /></Container>;
  }
  return user ? children : <Navigate to="/login" replace />;
};

const App = () => {
  const { user, organization, logout } = useAuth();

  return (
    <>
      <CssBaseline />
      <AppBar position="static">
        <Toolbar component="nav" aria-label="Navigare principală" sx={{ gap: { xs: 0.5, sm: 2 }, flexWrap: 'wrap' }}>
          <Typography component={Link} to="/" variant="h6" sx={{ flexGrow: 1, textDecoration: 'none', color: 'inherit' }}>
            {organization ? organization.name : 'Documente'}
          </Typography>
          {user && (
            <>
              <Button color="inherit" component={Link} to="/documents" startIcon={<BusinessCenterOutlinedIcon />}>Documente</Button>
              <Button color="inherit" component={Link} to="/folders" startIcon={<FolderOutlinedIcon />}>Foldere</Button>
              <Button color="inherit" component={Link} to="/members" startIcon={<GroupOutlinedIcon />}>Membri</Button>
              <Typography variant="body2" sx={{ display: { xs: 'none', md: 'block' } }}>
                {user.prenume} {user.nume} ({user.role === 'admin' ? 'administrator' : 'membru'})
              </Typography>
              <Button color="inherit" startIcon={<LogoutOutlinedIcon />} onClick={logout}>Ieșire</Button>
            </>
          )}
        </Toolbar>
      </AppBar>
      <Routes>
        <Route path="/" element={<Navigate to="/documents" replace />} />
        <Route path="/login" element={<Login />} />
        <Route path="/documents" element={<Protected><Documents /></Protected>} />
        <Route path="/documents/new" element={<Protected><DocumentForm /></Protected>} />
        <Route path="/documents/:id" element={<Protected><DocumentDetail /></Protected>} />
        <Route path="/folders" element={<Protected><Folders /></Protected>} />
        <Route path="/members" element={<Protected><Members /></Protected>} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  );
};

export default App;
