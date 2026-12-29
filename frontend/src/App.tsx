import { RouterProvider } from 'react-router-dom';
import { appRouter } from './routes/AppRoutes';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';


export function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <RouterProvider router={appRouter} />
      </ToastProvider>
    </AuthProvider>
  );
}

export default App;
