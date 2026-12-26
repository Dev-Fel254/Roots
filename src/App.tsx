import { MotionConfig } from 'framer-motion';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AuthProvider } from './context/AuthContext';
import { PreferencesProvider } from './context/PreferencesContext';
import { AboutPage } from './pages/AboutPage';
import { AddDetailsPage } from './pages/AddDetailsPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { CoordinatorDashboardPage } from './pages/CoordinatorDashboardPage';
import { FamilyTreePage } from './pages/FamilyTreePage';
import { HelpPage } from './pages/HelpPage';
import { HomePage } from './pages/HomePage';
import { InviteAcceptPage } from './pages/InviteAcceptPage';
import { MySubmissionsPage } from './pages/MySubmissionsPage';
import { SearchPage } from './pages/SearchPage';
import { SignInPage } from './pages/SignInPage';
import { StoriesPage } from './pages/StoriesPage';

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <PreferencesProvider>
        <AuthProvider>
          <BrowserRouter>
            <Layout>
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/tree" element={<FamilyTreePage />} />
                <Route path="/stories" element={<StoriesPage />} />
                <Route path="/add-details" element={<AddDetailsPage />} />
                <Route path="/search" element={<SearchPage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/help" element={<HelpPage />} />
                <Route path="/signin" element={<SignInPage />} />
                <Route path="/invite/:token" element={<InviteAcceptPage />} />
                <Route path="/coordinator" element={<CoordinatorDashboardPage />} />
                <Route path="/my-submissions" element={<MySubmissionsPage />} />
                <Route path="/admin" element={<AdminDashboardPage />} />
              </Routes>
            </Layout>
          </BrowserRouter>
        </AuthProvider>
      </PreferencesProvider>
    </MotionConfig>
  );
}

export default App;
