import { Building2, ChevronDown, Download, FileText } from 'lucide-react';

const ReportHeader = ({
  title,
  icon: Icon = FileText,
  isSuperAdmin,
  selectedCollege,
  setSelectedCollege,
  colleges,
  selectedCollegeData,
  onOpenReportModal,
  actionSlot = null,
}) => (
  <div className="mb-8">
    <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
      {/* Left Side: Title */}
      <div className="flex items-center gap-4">
        <div className="w-14 h-14 bg-blue-600 rounded-xl flex items-center justify-center shadow-lg">
          <Icon className="text-white" size={24} />
        </div>
        <div>
          <h1 className="text-3xl font-bold text-gray-900">{title}</h1>
        </div>
      </div>

      {/* Right Side: Actions */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:gap-4">
        {isSuperAdmin && (
          <div className="relative min-w-[200px]">
            <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={18} />
            <select
              value={selectedCollege}
              onChange={(e) => setSelectedCollege(e.target.value)}
              className="w-full pl-10 pr-10 py-2 bg-white border border-gray-300 rounded-lg shadow-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none appearance-none cursor-pointer text-sm font-medium"
            >
              <option value="">Central Warehouse (Global)</option>
              {colleges.map(college => (
                <option key={college._id} value={college._id}>
                  {college.name}
                </option>
              ))}
            </select>
            <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none">
              <ChevronDown size={16} className="text-gray-500" />
            </div>
          </div>
        )}

        {!isSuperAdmin && selectedCollegeData && (
          <div className="flex items-center gap-2 bg-blue-50 border border-blue-200 rounded-lg px-4 py-2">
            <Building2 className="text-blue-600" size={18} />
            <span className="text-xs font-semibold text-blue-600 uppercase tracking-wider">Campus:</span>
            <span className="text-sm font-bold text-blue-900">{selectedCollegeData.name}</span>
          </div>
        )}

        {actionSlot ? (
          actionSlot
        ) : onOpenReportModal ? (
          <button
            onClick={onOpenReportModal}
            className="flex items-center gap-2 px-6 py-2.5 bg-gradient-to-r from-purple-600 to-purple-700 text-white rounded-lg hover:from-purple-700 hover:to-purple-800 transition-all shadow-lg hover:shadow-xl font-medium whitespace-nowrap"
          >
            <Download size={18} />
            Generate Report
          </button>
        ) : null}
      </div>
    </div>
  </div>
);

export default ReportHeader;
