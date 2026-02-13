export function ErrorMessage({ message, type = "error" }) {
  const bgColor = type === "error" ? "bg-red-50" : "bg-yellow-50";
  const borderColor = type === "error" ? "border-red-200" : "border-yellow-200";
  const textColor = type === "error" ? "text-red-800" : "text-yellow-800";

  return (
    <div className={`${bgColor} border ${borderColor} rounded-lg p-4 mb-6`}>
      <p className={`${textColor} text-sm`}>{message}</p>
    </div>
  );
}
