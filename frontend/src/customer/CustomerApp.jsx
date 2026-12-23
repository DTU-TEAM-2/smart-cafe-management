import { CustomerProvider } from "./CustomerContext.jsx";
import CustomerLayout from "./CustomerLayout.jsx";

export default function CustomerApp({ onNavigateHome, embeddedInSite = false }) {
  return (
    <CustomerProvider>
      <CustomerLayout onNavigateHome={onNavigateHome} embeddedInSite={embeddedInSite} />
    </CustomerProvider>
  );
}
