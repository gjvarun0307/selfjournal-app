// Native-free stand-in so importing the journal plugin never touches expo-notifications in tests.
export const SchedulableTriggerInputTypes = { DAILY: "daily", DATE: "date" };
export const AndroidImportance = { DEFAULT: 3 };
export const setNotificationHandler = jest.fn();
export const setNotificationChannelAsync = jest.fn().mockResolvedValue(null);
export const getPermissionsAsync = jest.fn().mockResolvedValue({ status: "undetermined", canAskAgain: true });
export const requestPermissionsAsync = jest.fn().mockResolvedValue({ status: "granted" });
export const scheduleNotificationAsync = jest.fn().mockResolvedValue("id");
export const cancelScheduledNotificationAsync = jest.fn().mockResolvedValue(undefined);
export const getAllScheduledNotificationsAsync = jest.fn().mockResolvedValue([]);
export const DEFAULT_ACTION_IDENTIFIER = "expo.modules.notifications.actions.DEFAULT";
export const getLastNotificationResponse = jest.fn().mockReturnValue(null);
export const clearLastNotificationResponse = jest.fn();
export const addNotificationResponseReceivedListener = jest.fn().mockReturnValue({ remove: jest.fn() });
