"use client";

import * as React from "react";

/**
 * Set inside Creator Studio, Business Studio and Admin. Shared parts (Stat, for one) read
 * it to draw themselves the dashboard template's way there and stay as they are elsewhere.
 */
export const WorkspaceContext = React.createContext<{ home: string } | null>(null);

export const useWorkspace = () => React.useContext(WorkspaceContext);
