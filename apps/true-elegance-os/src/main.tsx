import { createRoot } from 'react-dom/client';
import App from './SessionApp';
import './styles.css';
import { I18nProvider } from './I18n';
createRoot(document.getElementById('root')!).render(<I18nProvider><App/></I18nProvider>);
