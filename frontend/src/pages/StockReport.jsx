import { useState, useEffect } from 'react';
import { Package, ShoppingCart, DollarSign, Building2 } from 'lucide-react';
import { useReportsData, formatCurrency } from './reports/useReportsData';
import ReportHeader from './reports/ReportHeader';

const StockReport = ({ currentUser }) => {
  const {
    isSuperAdmin,
    transactions,
    colleges,
    selectedCollege,
    setSelectedCollege,
    selectedCollegeData,
    academicCourses,
    courseOptions,
    receiptSettings,
    vendors,
    stockEntries,
    stockEntriesLoading,
    products,
    academicKits,
    availableCategories,
    fetchStockEntries,
    fetchProducts,
    fetchAcademicKits,
    calculateDayEndSales,
  } = useReportsData(currentUser, { autoFetchTransactions: false, autoFetchStock: true });

  useEffect(() => {
    fetchStockEntries();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-screen bg-background text-text-main p-6">
      <div className="mx-auto">
        <ReportHeader
          title="Stock Report"
          icon={Package}
          isSuperAdmin={isSuperAdmin}
          selectedCollege={selectedCollege}
          setSelectedCollege={setSelectedCollege}
          colleges={colleges}
          selectedCollegeData={selectedCollegeData}
        />

            <div className="space-y-6">
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <h2 className="text-2xl font-bold text-gray-900 mb-6">Stock Report</h2>
                <p className="text-gray-600 mb-6">View stock entries statistics and total amount collected from stock purchases.</p>

                {stockEntriesLoading ? (
                  <div className="text-center py-12">
                    <div className="w-8 h-8 border-2 border-blue-200 border-t-blue-600 rounded-full animate-spin mx-auto mb-4"></div>
                    <p className="text-gray-600">Loading stock statistics...</p>
                  </div>
                ) : (
                  <>
                    {/* Stock Statistics Cards */}
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                      {/* Total Stock Entries */}
                      <div className="bg-gradient-to-br from-blue-500 to-blue-600 rounded-xl shadow-lg p-6 text-white">
                        <div className="flex items-start justify-between">
                          <div>
                            <p className="text-xs uppercase tracking-wide text-blue-100 mb-1">Total Entries</p>
                            <p className="text-2xl font-bold text-white">{stockEntries.length}</p>
                            <p className="text-xs text-blue-100 mt-2">Stock purchase entries</p>
                          </div>
                          <div className="w-12 h-12 bg-blue-400/30 rounded-lg flex items-center justify-center">
                            <Package size={24} />
                          </div>
                        </div>
                      </div>

                      {/* Total Quantity */}
                      <div className="bg-gradient-to-br from-green-500 to-green-600 rounded-xl shadow-lg p-6 text-white">
                        <div className="flex items-start justify-between">
                          <div>
                            <p className="text-xs uppercase tracking-wide text-green-100 mb-1">Total Quantity</p>
                            <p className="text-2xl font-bold text-white">
                              {stockEntries.reduce((sum, entry) => sum + (entry.quantity || 0), 0).toLocaleString()}
                            </p>
                            <p className="text-xs text-green-100 mt-2">Items purchased</p>
                          </div>
                          <div className="w-12 h-12 bg-green-400/30 rounded-lg flex items-center justify-center">
                            <ShoppingCart size={24} />
                          </div>
                        </div>
                      </div>

                      {/* Total Cost */}
                      <div className="bg-gradient-to-br from-purple-500 to-purple-600 rounded-xl shadow-lg p-6 text-white">
                        <div className="flex items-start justify-between">
                          <div>
                            <p className="text-xs uppercase tracking-wide text-purple-100 mb-1">Total Cost</p>
                            <p className="text-2xl font-bold text-white">
                              {formatCurrency(stockEntries.reduce((sum, entry) => sum + (entry.totalCost || 0), 0))}
                            </p>
                            <p className="text-xs text-purple-100 mt-2">Amount spent</p>
                          </div>
                          <div className="w-12 h-12 bg-purple-400/30 rounded-lg flex items-center justify-center">
                            <DollarSign size={24} />
                          </div>
                        </div>
                      </div>

                      {/* Unique Vendors */}
                      <div className="bg-gradient-to-br from-orange-500 to-orange-600 rounded-xl shadow-lg p-6 text-white">
                        <div className="flex items-start justify-between">
                          <div>
                            <p className="text-xs uppercase tracking-wide text-orange-100 mb-1">Vendors</p>
                            <p className="text-2xl font-bold text-white">
                              {new Set(stockEntries.map(e => e.vendor?._id || e.vendor).filter(Boolean)).size}
                            </p>
                            <p className="text-xs text-orange-100 mt-2">Unique vendors</p>
                          </div>
                          <div className="w-12 h-12 bg-orange-400/30 rounded-lg flex items-center justify-center">
                            <Building2 size={24} />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Additional Statistics */}
                    {stockEntries.length > 0 && (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                        <div className="bg-white rounded-lg border border-gray-200 p-4">
                          <p className="text-sm text-gray-600 mb-1">Average Quantity per Entry</p>
                          <p className="text-xl font-bold text-gray-900">
                            {Math.round(stockEntries.reduce((sum, entry) => sum + (entry.quantity || 0), 0) / stockEntries.length)}
                          </p>
                        </div>
                        <div className="bg-white rounded-lg border border-gray-200 p-4">
                          <p className="text-sm text-gray-600 mb-1">Average Cost per Entry</p>
                          <p className="text-xl font-bold text-gray-900">
                            {formatCurrency(stockEntries.reduce((sum, entry) => sum + (entry.totalCost || 0), 0) / stockEntries.length)}
                          </p>
                        </div>
                        <div className="bg-white rounded-lg border border-gray-200 p-4">
                          <p className="text-sm text-gray-600 mb-1">Average Unit Price</p>
                          <p className="text-xl font-bold text-gray-900">
                            {(() => {
                              const totalQty = stockEntries.reduce((sum, entry) => sum + (entry.quantity || 0), 0);
                              const totalCost = stockEntries.reduce((sum, entry) => sum + (entry.totalCost || 0), 0);
                              return totalQty > 0 ? formatCurrency(totalCost / totalQty) : formatCurrency(0);
                            })()}
                          </p>
                        </div>
                      </div>
                    )}

                    {stockEntries.length === 0 && (
                      <div className="text-center py-12 bg-gray-50 rounded-lg">
                        <Package className="w-16 h-16 text-gray-300 mx-auto mb-4" />
                        <p className="text-gray-500">No stock entries found</p>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
      </div>

    </div>
  );
};

export default StockReport;
