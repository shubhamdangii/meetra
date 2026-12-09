/** Hidden approved events retain their database status; never assume visibility if extras failed to load. */
export const hostEventDisplayStatus = (status: string, isActive?: boolean) =>
  status !== "active" ? status : isActive === false ? "inactive" : isActive === true ? "active" : "visibility_unknown";
