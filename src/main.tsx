import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {initThemeBeforeMount} from './hooks/useTheme';
import './index.css';

initThemeBeforeMount();

createRoot(document.getElementById('root')!).render(<App />);
