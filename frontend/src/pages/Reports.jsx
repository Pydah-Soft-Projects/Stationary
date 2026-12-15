import TransactionsReport from './TransactionsReport';
import SaleReport from './SaleReport';
import StockReport from './StockReport';

const Reports = ({ currentUser, defaultTab = 'daily' }) => {
  if (defaultTab === 'monthly') {
    return <SaleReport currentUser={currentUser} />;
  }
  if (defaultTab === 'stock') {
    return <StockReport currentUser={currentUser} />;
  }
  return <TransactionsReport currentUser={currentUser} />;
};

export default Reports;
