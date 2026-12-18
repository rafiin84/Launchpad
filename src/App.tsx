import { Component, type ReactNode } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { useAuth } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import { AppLayout } from './components/layout/AppLayout';

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50 px-4">
          <h1 className="text-lg font-bold text-gray-900 mb-2">Something went wrong</h1>
          <p className="text-sm text-gray-500 mb-4 text-center max-w-md">{this.state.error.message}</p>
          <button
            onClick={() => { localStorage.clear(); window.location.href = '/login'; }}
            className={CTA_PRIMARY}
          >
            Clear session & sign in again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// Redirects to /login if not authenticated
function ProtectedLayout() {
  const { isLoggedIn } = useAuth();
  if (!isLoggedIn) return <Navigate to="/login" replace />;
  return <AppLayout />;
}

// Reviewers (Level 1/2/3) never get Companies (/portfolio) or Portal Users
// (/applicants) — hiding the nav link isn't enough on its own, since the
// route would still be directly reachable by URL.
function BlockedForReviewers({ children }: { children: ReactNode }) {
  const { isReviewer } = useAuth();
  if (isReviewer) return <Navigate to="/" replace />;
  return <>{children}</>;
}

import Login from './pages/Login';
import Callback from './pages/Callback';
import PortalCallback from './pages/PortalCallback';
import Home from './pages/Home';
import Companies from './pages/Companies';
import CompanyDetail from './pages/CompanyDetail';
import Conversations from './pages/Conversations';
import ConversationDetail from './pages/ConversationDetail';
import Knowledge from './pages/Knowledge';
import Introductions from './pages/Introductions';
import Applications from './pages/Applications';
import ApplicationDetail from './pages/ApplicationDetail';
import AddApplication from './pages/AddApplication';
import EditApplication from './pages/EditApplication';
import Portfolio from './pages/Portfolio';
import AddPortfolioCompany from './pages/AddPortfolioCompany';
import PortfolioCompanyDetail from './pages/PortfolioCompanyDetail';
import EditPortfolioCompany from './pages/EditPortfolioCompany';
import Funds from './pages/Funds';
import Documents from './pages/Documents';
import AddDocument from './pages/AddDocument';
import Discussions from './pages/Discussions';
import AddDiscussion from './pages/AddDiscussion';
import AddCompany from './pages/AddCompany';
import Profile from './pages/Profile';
import EditProfile from './pages/EditProfile';
import Settings from './pages/Settings';
import Activities from './pages/Activities';
import AddActivity from './pages/AddActivity';
import ActivityDetail from './pages/ActivityDetail';
import EditActivity from './pages/EditActivity';
import FounderCompany from './pages/FounderCompany';
import FounderApplicationForm from './pages/FounderApplicationForm';
import FounderApplicationTracker from './pages/FounderApplicationTracker';
import InvestorApplications from './pages/InvestorApplications';
import Applicants from './pages/Founders';
import ApplicantDetail from './pages/FounderDetail';
import InvestorFounders from './pages/InvestorFounders';
import FounderDetailPage from './pages/FounderDetailPage';
import PortfolioManagement from './pages/PortfolioManagement';
import Investments from './pages/Investments';
import ReportsAnalytics from './pages/ReportsAnalytics';
import SocialRadar from './pages/SocialRadar';
import DealFlowPipeline from './pages/DealFlowPipeline';
import DealFlowDetail from './pages/DealFlowDetail';
import InvestmentCommittee from './pages/InvestmentCommittee';
import InvestmentCommitteeDetail from './pages/InvestmentCommitteeDetail';
import TasksCalendar from './pages/TasksCalendar';
import FinanceUpdates from './pages/FinanceUpdates';
import Fundraising from './pages/Fundraising';
import InvestorRelations from './pages/InvestorRelations';
import Milestones from './pages/Milestones';
import { CTA_PRIMARY } from './components/ui/cta';

export default function App() {
  return (
    <ErrorBoundary>
    <BrowserRouter>
      <LanguageProvider>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/callback" element={<Callback />} />
          <Route path="/portal/callback" element={<PortalCallback />} />
          <Route element={<ProtectedLayout />}>
            <Route path="/" element={<Home />} />
            <Route path="/activities" element={<Activities />} />
            <Route path="/activities/new" element={<BlockedForReviewers><AddActivity /></BlockedForReviewers>} />
            <Route path="/activities/:id" element={<ActivityDetail />} />
            <Route path="/activities/:id/edit" element={<BlockedForReviewers><EditActivity /></BlockedForReviewers>} />
            <Route path="/company" element={<FounderCompany />} />
            <Route path="/companies" element={<Companies />} />
            <Route path="/companies/new" element={<AddCompany />} />
            <Route path="/companies/:id" element={<CompanyDetail />} />
            <Route path="/conversations" element={<Conversations />} />
            <Route path="/conversations/:id" element={<ConversationDetail />} />
            <Route path="/knowledge" element={<Knowledge />} />
            <Route path="/introductions" element={<Introductions />} />
            <Route path="/applications" element={<Applications />} />
            <Route path="/applications/apply" element={<FounderApplicationForm />} />
            <Route path="/applications/track" element={<FounderApplicationTracker />} />
            <Route path="/applications/review" element={<InvestorApplications />} />
            <Route path="/applications/new" element={<AddApplication />} />
            <Route path="/applications/:id" element={<ApplicationDetail />} />
            <Route path="/applications/:id/edit" element={<EditApplication />} />
            <Route path="/portfolio" element={<BlockedForReviewers><Portfolio /></BlockedForReviewers>} />
            <Route path="/portfolio/new" element={<BlockedForReviewers><AddPortfolioCompany /></BlockedForReviewers>} />
            <Route path="/portfolio/:id" element={<BlockedForReviewers><PortfolioCompanyDetail /></BlockedForReviewers>} />
            <Route path="/portfolio/:id/edit" element={<BlockedForReviewers><EditPortfolioCompany /></BlockedForReviewers>} />
            <Route path="/founders" element={<InvestorFounders />} />
            <Route path="/founders/:id" element={<FounderDetailPage />} />
            <Route path="/portfolio-management" element={<BlockedForReviewers><PortfolioManagement /></BlockedForReviewers>} />
            <Route path="/reports" element={<BlockedForReviewers><ReportsAnalytics /></BlockedForReviewers>} />
            <Route path="/social-radar" element={<BlockedForReviewers><SocialRadar /></BlockedForReviewers>} />
            <Route path="/investments" element={<BlockedForReviewers><Investments /></BlockedForReviewers>} />
            <Route path="/deal-flow" element={<BlockedForReviewers><DealFlowPipeline /></BlockedForReviewers>} />
            <Route path="/deal-flow/:id" element={<BlockedForReviewers><DealFlowDetail /></BlockedForReviewers>} />
            <Route path="/investment-committee" element={<BlockedForReviewers><InvestmentCommittee /></BlockedForReviewers>} />
            <Route path="/investment-committee/:id" element={<BlockedForReviewers><InvestmentCommitteeDetail /></BlockedForReviewers>} />
            <Route path="/tasks" element={<TasksCalendar />} />
            <Route path="/finance-updates" element={<FinanceUpdates />} />
            <Route path="/fundraising" element={<Fundraising />} />
            <Route path="/investor-relations" element={<InvestorRelations />} />
            <Route path="/milestones" element={<Milestones />} />
            <Route path="/applicants" element={<BlockedForReviewers><Applicants /></BlockedForReviewers>} />
            <Route path="/applicants/:id" element={<BlockedForReviewers><ApplicantDetail /></BlockedForReviewers>} />
            <Route path="/funds" element={<Funds />} />
            <Route path="/documents" element={<Documents />} />
            <Route path="/documents/new" element={<AddDocument />} />
            <Route path="/discussions" element={<Discussions />} />
            <Route path="/discussions/new" element={<AddDiscussion />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/profile/edit" element={<EditProfile />} />
            <Route path="/settings" element={<Settings />} />
          </Route>
        </Routes>
      </AuthProvider>
      </LanguageProvider>
    </BrowserRouter>
    </ErrorBoundary>
  );
}
