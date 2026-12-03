package com.tank.game;

/**
 * Service 与 WebView 之间的模块事件桥。
 * Service 收到旋钮/按键事件后，通过这里交给前台 Activity 注入网页；
 * accepting 由 Activity 生命周期维护（前台才消费事件）。
 */
public final class ModuleBridge {

    /** 网页 -> 原生：当前是否处于可接收旋钮输入的状态（Activity 在前台） */
    private static volatile boolean accepting = false;

    /** 原生 -> 网页：事件接收方 */
    public interface Listener {
        void onKnobRotate(int dir);

        void onKnobButton(int action);
    }

    private static volatile Listener listener;

    private ModuleBridge() {
    }

    public static void setListener(Listener l) {
        listener = l;
    }

    public static void clearListener(Listener l) {
        if (listener == l) listener = null;
    }

    public static void setAccepting(boolean value) {
        accepting = value;
    }

    public static boolean isAccepting() {
        return accepting;
    }

    /** @return 是否已交给网页处理 */
    public static boolean dispatchRotate(int dir) {
        Listener l = listener;
        if (l == null) return false;
        l.onKnobRotate(dir);
        return true;
    }

    public static boolean dispatchButton(int action) {
        Listener l = listener;
        if (l == null) return false;
        l.onKnobButton(action);
        return true;
    }
}
